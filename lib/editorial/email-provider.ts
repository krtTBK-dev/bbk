import { randomUUID, createHmac } from 'node:crypto';

export const OFFICIAL_GMAIL_ADDRESS = 'krtbukitkepayang@gmail.com';

export type AppsScriptGmailProviderConfiguration = {
  provider: 'apps_script_gmail';
  webAppUrl: string;
  sharedSecret: string;
  from: typeof OFFICIAL_GMAIL_ADDRESS;
};

export type EmailProviderConfiguration = AppsScriptGmailProviderConfiguration;

export class EmailProviderConfigurationError extends Error {
  constructor() { super('Email provider configuration is incomplete or unsupported.'); }
}

export class EmailDeliveryError extends Error {
  readonly retryable: boolean;
  readonly code: string;
  constructor(code: string, retryable: boolean) {
    super('Email provider did not confirm delivery.');
    this.name = 'EmailDeliveryError';
    this.code = code;
    this.retryable = retryable;
  }
}

export type ComplaintNotification = {
  id: string;
  name: string;
  contact: string;
  subject: string;
  message: string;
  createdAt: string;
};

export type EmailSender = {
  sendInvitation(input: {
    idempotencyKey: string;
    to: string;
    actionLink: string;
    targetRole: 'journalist' | 'assistant_chief_editor' | 'chief_editor';
  }): Promise<{ providerMessageId: string }>;
  sendComplaintNotification(input: {
    idempotencyKey: string;
    complaint: ComplaintNotification;
  }): Promise<{ providerMessageId: string }>;
  sendSmokeTest(input: { idempotencyKey: string; testId: string }): Promise<{ providerMessageId: string }>;
};

function validEmail(value: string) {
  return value.length <= 320 && !/[\r\n]/.test(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validAppsScriptUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'script.google.com' && !url.username && !url.password
      && /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname) && !url.search && !url.hash;
  } catch { return false; }
}

export function getEmailProviderConfiguration(env: NodeJS.ProcessEnv = process.env): EmailProviderConfiguration {
  const provider = env.BBK_EMAIL_PROVIDER?.trim().toLowerCase() ?? '';
  if (provider === 'apps_script_gmail') {
    const webAppUrl = env.BBK_GMAIL_APPS_SCRIPT_URL?.trim() ?? '';
    const sharedSecret = env.BBK_GMAIL_APPS_SCRIPT_SECRET?.trim() ?? '';
    if (!validAppsScriptUrl(webAppUrl) || Buffer.byteLength(sharedSecret, 'utf8') < 32) {
      throw new EmailProviderConfigurationError();
    }
    return { provider, webAppUrl, sharedSecret, from: OFFICIAL_GMAIL_ADDRESS };
  }
  throw new EmailProviderConfigurationError();
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

function invitationMessage(to: string, actionLink: string, targetRole: 'journalist' | 'assistant_chief_editor' | 'chief_editor') {
  if (!validEmail(to)) throw new EmailDeliveryError('recipient_invalid', false);
  let link: URL;
  try { link = new URL(actionLink); }
  catch { throw new EmailDeliveryError('auth_link_invalid', false); }
  if (link.protocol !== 'https:' || link.username || link.password) throw new EmailDeliveryError('auth_link_invalid', false);
  const roleName = targetRole === 'assistant_chief_editor' ? 'Penolong Ketua Editor'
    : targetRole === 'chief_editor' ? 'Ketua Editor' : 'Wartawan';
  const subject = 'Jemputan pasukan editorial Berita Bukit Kepayang';
  const text = `Anda dijemput menyertai pasukan editorial BBK sebagai ${roleName}.\n\nLengkapkan pendaftaran melalui pautan selamat ini: ${link.toString()}\n\nPautan ini sekali guna dan tertakluk pada tempoh sah yang ditetapkan.`;
  const html = `<p>Anda dijemput menyertai pasukan editorial Berita Bukit Kepayang sebagai <strong>${escapeHtml(roleName)}</strong>.</p><p><a href="${escapeHtml(link.toString())}">Terima jemputan dan lengkapkan pendaftaran</a></p><p>Pautan ini sekali guna dan tertakluk pada tempoh sah yang ditetapkan.</p>`;
  return { to, subject, text, html };
}

function appsScriptUrl(value: string) {
  if (!validAppsScriptUrl(value)) throw new EmailDeliveryError('apps_script_url_invalid', false);
  return value;
}

async function sendThroughAppsScript(
  configuration: AppsScriptGmailProviderConfiguration,
  input: { idempotencyKey: string; action: string; to: string; subject: string; text: string; html?: string; testId?: string },
  fetchImpl: typeof fetch,
) {
  const payloadJson = JSON.stringify({
    action: input.action,
    deliveryId: input.idempotencyKey,
    to: input.to,
    subject: input.subject,
    textBody: input.text,
    ...(input.html ? { htmlBody: input.html } : {}),
    ...(input.testId ? { testId: input.testId } : {}),
  });
  const timestamp = String(Date.now());
  const nonce = randomUUID();
  const signature = createHmac('sha256', configuration.sharedSecret)
    .update(`${timestamp}\n${nonce}\n${payloadJson}`, 'utf8').digest('hex');
  let response: Response;
  try {
    response = await fetchImpl(appsScriptUrl(configuration.webAppUrl), {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timestamp, nonce, payload: payloadJson, signature }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new EmailDeliveryError('gmail_apps_script_network', true);
  }
  if (!response.ok) {
    const retryable = response.status === 408 || response.status === 409 || response.status === 429 || response.status >= 500;
    throw new EmailDeliveryError(retryable ? `gmail_apps_script_http_${response.status}` : `gmail_apps_script_rejected_${response.status}`, retryable);
  }
  let receipt: unknown;
  try { receipt = await response.json(); }
  catch { throw new EmailDeliveryError('gmail_apps_script_invalid_ack', true); }
  const result = receipt && typeof receipt === 'object' ? receipt as Record<string, unknown> : {};
  const receiptData = result.receipt && typeof result.receipt === 'object' ? result.receipt as Record<string, unknown> : {};
  if (result.ok !== true) {
    const code = typeof result.code === 'string' && /^[a-z0-9_-]{1,64}$/i.test(result.code) ? result.code : 'gmail_apps_script_rejected';
    const retryable = result.retryable === true;
    throw new EmailDeliveryError(code, retryable);
  }
  if (receiptData.account !== OFFICIAL_GMAIL_ADDRESS || typeof receiptData.messageId !== 'string' || !receiptData.messageId) {
    throw new EmailDeliveryError('gmail_apps_script_invalid_receipt', true);
  }
  return { providerMessageId: receiptData.messageId };
}

/** All editorial transactional email is sent via the authenticated Gmail Apps Script. */
export function createEmailSender(
  configuration: EmailProviderConfiguration = getEmailProviderConfiguration(),
  fetchImpl: typeof fetch = fetch,
): EmailSender {
  const deliver = (input: { idempotencyKey: string; action: string; to: string; subject: string; text: string; html?: string; testId?: string }) =>
    sendThroughAppsScript(configuration, input, fetchImpl);
  return {
    async sendInvitation({ idempotencyKey, to, actionLink, targetRole }) {
      const message = invitationMessage(to, actionLink, targetRole);
      return deliver({ ...message, idempotencyKey, action: 'send_invitation' });
    },
    async sendComplaintNotification({ idempotencyKey, complaint }) {
      const text = [
        'Aduan baharu diterima oleh portal Berita Bukit Kepayang.',
        `Rujukan: ${complaint.id}`,
        `Diterima: ${complaint.createdAt}`,
        `Nama: ${complaint.name}`,
        `Hubungan: ${complaint.contact}`,
        `Perkara: ${complaint.subject}`,
        '',
        'Butiran aduan:',
        complaint.message,
      ].join('\n');
      const html = `<p>Aduan baharu diterima oleh portal Berita Bukit Kepayang.</p><dl><dt>Rujukan</dt><dd>${escapeHtml(complaint.id)}</dd><dt>Diterima</dt><dd>${escapeHtml(complaint.createdAt)}</dd><dt>Nama</dt><dd>${escapeHtml(complaint.name)}</dd><dt>Hubungan</dt><dd>${escapeHtml(complaint.contact)}</dd><dt>Perkara</dt><dd>${escapeHtml(complaint.subject)}</dd></dl><p><strong>Butiran aduan</strong></p><p>${escapeHtml(complaint.message).replace(/\n/g, '<br>')}</p>`;
      const message = { to: OFFICIAL_GMAIL_ADDRESS, subject: `[Aduan BBK] ${complaint.subject.slice(0, 120)}`, text, html };
      return deliver({ ...message, idempotencyKey, action: 'send_complaint' });
    },
    async sendSmokeTest({ idempotencyKey, testId }) {
      if (!/^[a-zA-Z0-9_-]{8,100}$/.test(testId)) throw new EmailDeliveryError('smoke_test_id_invalid', false);
      return deliver({
        idempotencyKey,
        action: 'smoke_test',
        to: OFFICIAL_GMAIL_ADDRESS,
        subject: `[BBK Gmail staging test] ${testId}`,
        text: `Ujian penghantaran sebenar Gmail Apps Script untuk staging BBK.\nRujukan ujian: ${testId}\nPenghantar yang dijangka: ${OFFICIAL_GMAIL_ADDRESS}\n\nAbaikan mesej ini; ia dijana oleh acceptance preflight.`,
        testId,
      });
    },
  };
}
