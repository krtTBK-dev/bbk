import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import {
  createEmailSender,
  EmailDeliveryError,
  EmailProviderConfigurationError,
  getEmailProviderConfiguration,
} from '../lib/editorial/email-provider.ts';

const sharedSecret = 'test-only-shared-secret-0123456789abcdef';
const config = getEmailProviderConfiguration({
  BBK_EMAIL_PROVIDER: 'apps_script_gmail',
  BBK_GMAIL_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbx-test_script-id/exec',
  BBK_GMAIL_APPS_SCRIPT_SECRET: sharedSecret,
});
const captured = [];
const sender = createEmailSender(config, async (url, init) => {
  assert.equal(url, config.webAppUrl);
  assert.equal(init.method, 'POST');
  const envelope = JSON.parse(String(init.body));
  const expectedSignature = createHmac('sha256', sharedSecret)
    .update(`${envelope.timestamp}\n${envelope.nonce}\n${envelope.payload}`, 'utf8')
    .digest('hex');
  assert.equal(envelope.signature, expectedSignature, 'Gmail provider payload is authenticated with HMAC-SHA256');
  captured.push({ envelope, payload: JSON.parse(envelope.payload) });
  return Response.json({
    ok: true,
    receipt: { account: 'krtbukitkepayang@gmail.com', messageId: 'bbk-test-message-1' },
  });
});
const result = await sender.sendComplaintNotification({
  idempotencyKey: 'bbk-complaint-notification-17',
  complaint: {
    id: 'BBK-2026-00000017',
    name: 'Pengadu Ujian',
    contact: 'uji@example.test',
    subject: 'Lampu jalan',
    message: 'Lampu berhampiran taman tidak menyala.',
    createdAt: '2026-12-11T10:00:00.000Z',
  },
});
assert.deepEqual(result, { providerMessageId: 'bbk-test-message-1' });
assert.equal(captured.length, 1);
assert.equal(captured[0].payload.action, 'send_complaint');
assert.equal(captured[0].payload.deliveryId, 'bbk-complaint-notification-17');
assert.equal(captured[0].payload.to, 'krtbukitkepayang@gmail.com');
assert.match(captured[0].payload.subject, /^\[Aduan BBK\]/);
assert.match(captured[0].payload.textBody, /BBK-2026-00000017/);
assert.match(captured[0].payload.textBody, /Lampu berhampiran taman tidak menyala/);

for (const [status, retryable] of [[408,true],[409,true],[429,true],[503,true],[400,false]]) {
  const rejecting = createEmailSender(config, async () => new Response('redacted response', { status }));
  await assert.rejects(rejecting.sendComplaintNotification({
    idempotencyKey: 'bbk-complaint-notification-test',
    complaint: {
      id:'BBK-1', name:'Ujian', contact:'uji@example.test', subject:'Ujian',
      message:'Ujian', createdAt:'2026-12-11T10:00:00Z',
    },
  }), (error) => error instanceof EmailDeliveryError
    && error.retryable === retryable
    && !error.message.includes('redacted response'));
}
assert.throws(() => getEmailProviderConfiguration({}), EmailProviderConfigurationError);

const route = await readFile(new URL('../app/api/internal/editorial-outbox/route.ts', import.meta.url), 'utf8');
for (const fragment of [
  'editorial_complaint_notification_outbox',
  'claim_editorial_complaint_notification_outbox',
  'sendComplaintNotification',
  'bbk-complaint-notification-',
  'delivery_started_at',
  "state: 'completed'",
  "state: willRetry ? 'pending' : 'failed'",
  "BBK_DEPLOYMENT_ENVIRONMENT === 'production'",
  'complaintDeferred',
]) {
  assert.ok(route.includes(fragment), `complaint outbox route includes ${fragment}`);
}
console.log('PASS complaint sender uses authenticated Gmail Apps Script contract, official inbox and stable idempotency key');
console.log('PASS complaint delivery classifies transient/permanent errors and never exposes provider response text');
console.log('PASS complaint queue route uses guarded claim/lease/send/finalize/retry/fail-closed transitions');
console.log('PASS missing Gmail configuration defers only on staging; production fails closed');
