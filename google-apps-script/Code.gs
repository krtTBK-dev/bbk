const BBK_OFFICIAL_GMAIL = 'krtbukitkepayang@gmail.com';
const BBK_SECRET_PROPERTY = 'BBK_GMAIL_APPS_SCRIPT_SECRET';
const BBK_RECEIPT_PREFIX = 'BBK_GMAIL_RECEIPT_';
const BBK_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

/** Run once from the Apps Script editor to grant the owner Gmail send permission before staging preflight. */
function authorizeGmail() {
  const account = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (account !== BBK_OFFICIAL_GMAIL) throw safeError_('gmail_identity_mismatch');
  GmailApp.getRemainingDailyQuota();
  console.log(JSON.stringify({ event: 'bbk_gmail_authorization_ready', account: account }));
  return account;
}

/** Web app runs as the authorized KRT Gmail account. The HMAC-authenticated POST is the only public surface. */
function doPost(event) {
  try {
    const envelope = JSON.parse(event && event.postData && event.postData.contents || '{}');
    const payloadJson = typeof envelope.payload === 'string' ? envelope.payload : '';
    const payload = JSON.parse(payloadJson || '{}');
    verifyRequest_(envelope, payloadJson);
    const account = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
    if (account !== BBK_OFFICIAL_GMAIL) return json_({ ok: false, code: 'gmail_identity_mismatch', retryable: false });

    if (payload.action === 'health') {
      return json_({ ok: true, receipt: { account: account, messageId: 'health-check' } });
    }
    if (!['send_invitation', 'send_complaint', 'smoke_test'].includes(payload.action)) {
      return json_({ ok: false, code: 'action_not_allowed', retryable: false });
    }
    if (!validDeliveryId_(payload.deliveryId) || !validEmail_(payload.to)
        || typeof payload.subject !== 'string' || !payload.subject.trim() || payload.subject.length > 180
        || typeof payload.textBody !== 'string' || !payload.textBody.trim() || payload.textBody.length > 12000
        || (payload.htmlBody !== undefined && (typeof payload.htmlBody !== 'string' || payload.htmlBody.length > 20000))) {
      return json_({ ok: false, code: 'payload_invalid', retryable: false });
    }
    if ((payload.action === 'send_complaint' || payload.action === 'smoke_test')
        && payload.to.trim().toLowerCase() !== BBK_OFFICIAL_GMAIL) {
      return json_({ ok: false, code: 'recipient_not_allowed', retryable: false });
    }
    if (payload.action === 'smoke_test'
        && (typeof payload.testId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(payload.testId))) {
      return json_({ ok: false, code: 'smoke_test_id_invalid', retryable: false });
    }

    const receipt = sendOnce_(payload, account);
    return json_({ ok: true, receipt: receipt });
  } catch (error) {
    const code = error && error.safeCode ? error.safeCode : 'gmail_apps_script_internal';
    console.error(JSON.stringify({ event: 'bbk_gmail_delivery_failed', code: code }));
    return json_({ ok: false, code: code, retryable: code === 'gmail_send_failed' || code === 'gmail_receipt_uncertain' });
  }
}

function verifyRequest_(envelope, payloadJson) {
  const timestamp = String(envelope.timestamp || '');
  const nonce = String(envelope.nonce || '');
  const signature = String(envelope.signature || '').toLowerCase();
  const milliseconds = Number(timestamp);
  if (!Number.isFinite(milliseconds) || Math.abs(Date.now() - milliseconds) > BBK_MAX_CLOCK_SKEW_MS
      || !/^[0-9a-f-]{36}$/i.test(nonce) || !/^[0-9a-f]{64}$/.test(signature) || !payloadJson) {
    throw safeError_('request_auth_invalid');
  }
  const secret = PropertiesService.getScriptProperties().getProperty(BBK_SECRET_PROPERTY) || '';
  if (secret.length < 32) throw safeError_('script_secret_unconfigured');
  const signedText = timestamp + '\n' + nonce + '\n' + payloadJson;
  const expected = toHex_(Utilities.computeHmacSha256Signature(signedText, secret));
  if (!constantTimeEqual_(expected, signature)) throw safeError_('request_auth_invalid');

  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cacheKey = 'bbk_nonce_' + sha256Hex_(nonce);
    if (cache.get(cacheKey)) throw safeError_('request_replayed');
    cache.put(cacheKey, '1', 300);
  } finally {
    lock.releaseLock();
  }
}

function sendOnce_(payload, account) {
  const properties = PropertiesService.getScriptProperties();
  const receiptKey = BBK_RECEIPT_PREFIX + sha256Hex_(payload.deliveryId);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const stored = properties.getProperty(receiptKey);
    if (stored) {
      const previous = JSON.parse(stored);
      return Object.assign({}, previous, { duplicate: true });
    }

    // Recovery for a process interrupted after Gmail accepted the message but before the receipt was persisted.
    const marker = 'BBK_DELIVERY_ID:' + payload.deliveryId;
    const existing = GmailApp.search('in:sent "' + marker + '"', 0, 1);
    if (existing.length) {
      const recovered = { account: account, messageId: 'gmail-thread-' + existing[0].getId(), sentAt: new Date().toISOString() };
      properties.setProperty(receiptKey, JSON.stringify(recovered));
      return Object.assign({}, recovered, { duplicate: true });
    }

    const body = payload.textBody + '\n\n' + marker;
    const options = { name: 'KRT Taman Bukit Kepayang' };
    if (payload.htmlBody) options.htmlBody = payload.htmlBody + '<p style="color:#777;font-size:11px">' + marker + '</p>';
    GmailApp.sendEmail(payload.to, payload.subject, body, options);
    const receipt = { account: account, messageId: 'bbk-' + sha256Hex_(payload.deliveryId).slice(0, 24), sentAt: new Date().toISOString() };
    properties.setProperty(receiptKey, JSON.stringify(receipt));
    trimReceipts_(properties);
    console.log(JSON.stringify({ event: 'bbk_gmail_delivery_sent', action: payload.action, receiptId: receipt.messageId, testId: payload.testId || null }));
    return receipt;
  } catch (error) {
    if (error && error.safeCode) throw error;
    const wrapped = safeError_('gmail_send_failed');
    throw wrapped;
  } finally {
    lock.releaseLock();
  }
}

function trimReceipts_(properties) {
  const all = properties.getProperties();
  const keys = Object.keys(all).filter(function (key) { return key.indexOf(BBK_RECEIPT_PREFIX) === 0; });
  if (keys.length <= 1500) return;
  keys.sort(function (a, b) {
    const aTime = Date.parse(JSON.parse(all[a]).sentAt || '') || 0;
    const bTime = Date.parse(JSON.parse(all[b]).sentAt || '') || 0;
    return aTime - bTime;
  });
  keys.slice(0, keys.length - 1200).forEach(function (key) { properties.deleteProperty(key); });
}

function validEmail_(value) {
  return typeof value === 'string' && value.length <= 320 && !/[\r\n]/.test(value)
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validDeliveryId_(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 200 && /^[a-zA-Z0-9._:-]+$/.test(value);
}
function toHex_(bytes) {
  return bytes.map(function (byte) { return ('0' + ((byte + 256) % 256).toString(16)).slice(-2); }).join('');
}
function sha256Hex_(value) {
  return toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8));
}
function constantTimeEqual_(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}
function safeError_(code) {
  const error = new Error(code);
  error.safeCode = code;
  return error;
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
