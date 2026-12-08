import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  createEmailSender, EmailDeliveryError, EmailProviderConfigurationError,
  getEmailProviderConfiguration, OFFICIAL_GMAIL_ADDRESS,
} from '../lib/editorial/email-provider.ts';
import {
  getComplaintRetryDelayMs, submitComplaintAndNotify,
} from '../lib/editorial/complaint-notification.ts';
import { readFile } from 'node:fs/promises';

const secret = 'test-only-shared-secret-0123456789abcdef';
const webAppUrl = 'https://script.google.com/macros/s/AKfycbx-test_script-id/exec';
const config = getEmailProviderConfiguration({
  BBK_EMAIL_PROVIDER: 'apps_script_gmail',
  BBK_GMAIL_APPS_SCRIPT_URL: webAppUrl,
  BBK_GMAIL_APPS_SCRIPT_SECRET: secret,
});
assert.equal(config.provider, 'apps_script_gmail');
assert.equal(config.from, OFFICIAL_GMAIL_ADDRESS);
assert.throws(() => getEmailProviderConfiguration({ BBK_EMAIL_PROVIDER: 'apps_script_gmail' }), EmailProviderConfigurationError);
assert.throws(() => getEmailProviderConfiguration({
  BBK_EMAIL_PROVIDER: 'apps_script_gmail',
  BBK_GMAIL_APPS_SCRIPT_URL: 'https://attacker.example/exec',
  BBK_GMAIL_APPS_SCRIPT_SECRET: secret,
}), EmailProviderConfigurationError);
assert.equal(getComplaintRetryDelayMs(1), 30_000);
assert.equal(getComplaintRetryDelayMs(5), 8 * 60_000);
assert.equal(getComplaintRetryDelayMs(9), 10 * 60_000);

let request;
const sender = createEmailSender(config, async (url, init) => {
  request = { url, init, envelope: JSON.parse(init.body) };
  const { timestamp, nonce, payload: payloadJson } = request.envelope;
  assert.equal(url, webAppUrl);
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'follow');
  assert.equal(request.envelope.signature, createHmac('sha256', secret).update(`${timestamp}\n${nonce}\n${payloadJson}`).digest('hex'));
  return Response.json({ ok: true, receipt: { account: OFFICIAL_GMAIL_ADDRESS, messageId: 'gmail-receipt-1' } });
});
const complaint = {
  id: 'c-123', name: '<resident>', contact: 'resident@example.test', subject: 'Lampu rosak',
  message: 'Lampu di jalan\nTolong semak', createdAt: '2026-12-08T00:00:00.000Z',
};
const sent = await sender.sendComplaintNotification({ idempotencyKey: 'bbk-complaint-c-123', complaint });
assert.deepEqual(sent, { providerMessageId: 'gmail-receipt-1' });
const payload = JSON.parse(request.envelope.payload);
assert.equal(payload.action, 'send_complaint');
assert.equal(payload.to, OFFICIAL_GMAIL_ADDRESS);
assert.equal(payload.deliveryId, 'bbk-complaint-c-123');
assert.match(payload.textBody, /Lampu di jalan/);
assert.match(payload.htmlBody, /&lt;resident&gt;/);
assert.doesNotMatch(payload.htmlBody, /<resident>/);
console.log('PASS Gmail adapter: HMAC envelope, fixed KRT recipient, stable delivery id, escaped complaint content, verified Apps Script receipt');

await assert.rejects(createEmailSender(config, async () => Response.json({ ok: false, code: 'recipient_not_allowed', retryable: false }))
  .sendComplaintNotification({ idempotencyKey: 'bbk-complaint-c-123', complaint }),
(error) => error instanceof EmailDeliveryError && error.code === 'recipient_not_allowed' && !error.retryable);
await assert.rejects(createEmailSender(config, async () => new Response('unavailable', { status: 503 }))
  .sendSmokeTest({ idempotencyKey: 'bbk-staging-smoke-12345678', testId: 'bbk-staging-test-123456' }),
(error) => error instanceof EmailDeliveryError && error.retryable);
await assert.rejects(createEmailSender(config, async () => Response.json({ ok: true, receipt: { account: 'other@gmail.com', messageId: 'wrong' } }))
  .sendSmokeTest({ idempotencyKey: 'bbk-staging-smoke-12345678', testId: 'bbk-staging-test-123456' }),
(error) => error instanceof EmailDeliveryError && error.code === 'gmail_apps_script_invalid_receipt');
console.log('PASS Gmail adapter failures: permanent rejection, transient HTTP failure, and mismatched sender receipt are handled fail-closed');

function memoryStore({ sentStatus = 'pending' } = {}) {
  const state = { inserted: null, attempts: 0, sent: false, failure: null, status: sentStatus };
  const store = {
    state,
    async insert(submission) {
      state.inserted = { id: 'complaint-42', ...submission };
      return { id: 'complaint-42', notificationStatus: state.status, duplicate: false };
    },
    async claim() {
      if (state.status === 'sent' || state.attempts >= 5) return null;
      state.attempts += 1;
      state.status = 'processing';
      return {
        id: 'complaint-42', name: state.inserted.name, contact: state.inserted.contact,
        subject: state.inserted.subject, message: state.inserted.message,
        createdAt: '2026-12-08T00:00:00.000Z', attempts: state.attempts, leaseToken: `lease-${state.attempts}`,
      };
    },
    async markSent() { state.sent = true; state.status = 'sent'; return true; },
    async markFailure(_claim, failure) { state.failure = failure; state.status = failure.status; return true; },
  };
  return store;
}
const submission = {
  submissionKey: 'c2059001-d2c5-4634-b882-fb3661a9f3d9', name: 'Test resident',
  contact: 'resident@example.test', subject: 'Lampu rosak', message: 'Butiran aduan',
};
const savedFirstStore = memoryStore();
const accepted = await submitComplaintAndNotify(savedFirstStore, submission, () => ({
  async sendInvitation() { assert.fail('complaint must not invoke invitation sender'); },
  async sendSmokeTest() { assert.fail('complaint must not invoke smoke sender'); },
  async sendComplaintNotification({ complaint: value }) {
    assert.ok(savedFirstStore.state.inserted, 'complaint must be committed before email delivery');
    assert.equal(value.message, submission.message);
    return { providerMessageId: 'receipt' };
  },
}), 1_800_000_000_000);
assert.equal(accepted.notificationStatus, 'sent');
assert.equal(savedFirstStore.state.sent, true);
console.log('PASS complaint acceptance: record is persisted before sender call and transitions to sent after Gmail receipt');

const failedStore = memoryStore();
const failed = await submitComplaintAndNotify(failedStore, submission, () => ({
  async sendComplaintNotification() {
    assert.ok(failedStore.state.inserted, 'provider failure must not pre-empt database insert');
    throw new EmailDeliveryError('gmail_apps_script_network', true);
  },
}), 1_800_000_000_000);
assert.equal(failed.notificationStatus, 'queued');
assert.equal(failedStore.state.inserted.message, submission.message);
assert.equal(failedStore.state.status, 'pending');
assert.equal(failedStore.state.failure.errorCode, 'gmail_apps_script_network');
assert.equal(failedStore.state.failure.nextAttemptAt, new Date(1_800_000_030_000).toISOString());
console.log('PASS complaint resilience: failed Gmail send leaves the Supabase complaint intact with a safe failure code and scheduled retry');

const finalFailureStore = memoryStore();
finalFailureStore.state.inserted = { id: 'complaint-42', ...submission };
finalFailureStore.state.attempts = 4;
const finalFailure = await submitComplaintAndNotify(finalFailureStore, submission, () => ({
  async sendComplaintNotification() { throw new EmailDeliveryError('gmail_recipient_rejected', false); },
}), 1_800_000_000_000);
assert.equal(finalFailure.notificationStatus, 'failed');
assert.equal(finalFailureStore.state.status, 'failed');
assert.equal(finalFailureStore.state.inserted.message, submission.message);
console.log('PASS terminal mail failure: retry state closes after a permanent provider refusal without deleting the complaint');

const endpoint = await readFile(new URL('../app/api/editorial/complaints/route.ts', import.meta.url), 'utf8');
const firstInsert = endpoint.indexOf('submitComplaintAndNotify(');
assert.ok(firstInsert > 0);
assert.match(endpoint, /isSameOriginMutation\(request\)/);
assert.match(endpoint, /submissionKey/);
assert.match(endpoint, /Honeypot/);
assert.match(endpoint, /notificationStatus: result\.notificationStatus/);
const ui = await readFile(new URL('../components/editorial-form.tsx', import.meta.url), 'utf8');
assert.match(ui, /fetch\('\/api\/editorial\/complaints'/);
assert.match(ui, /tetap disimpan dalam pangkalan data walaupun notifikasi e-mel gagal/);
const gas = await readFile(new URL('../google-apps-script/Code.gs', import.meta.url), 'utf8');
assert.match(gas, /function authorizeGmail\(\)/);
assert.match(gas, /computeHmacSha256Signature/);
assert.match(gas, /payload\.to\.trim\(\)\.toLowerCase\(\) !== BBK_OFFICIAL_GMAIL/);
assert.match(gas, /bbk_gmail_delivery_sent/);
const manifest = JSON.parse(await readFile(new URL('../google-apps-script/appsscript.json', import.meta.url), 'utf8'));
assert.equal(manifest.webapp.executeAs, 'USER_DEPLOYING');
assert.equal(manifest.webapp.access, 'ANYONE_ANONYMOUS');
const setupScript = await readFile(new URL('../supabase/staging/SETUP.md', import.meta.url), 'utf8');
assert.match(setupScript, /clasp login --no-localhost/);
assert.match(setupScript, /experimental\/not working/i);
assert.doesNotMatch(setupScript, /bash scripts\/setup-krt-gmail-appsscript\.sh/);
const workflow = await readFile(new URL('../.github/workflows/editorial-staging.yml', import.meta.url), 'utf8');
assert.match(workflow, /BBK_GMAIL_APPS_SCRIPT_SECRET/);
assert.match(workflow, /20261208060000_bbk_complaints_gmail_notifications\.sql/);
assert.doesNotMatch(workflow, /RESEND_API_KEY|BBK_STAGING_EMAIL_DOMAIN|BBK_STAGING_EMAIL_FROM/);
assert.match(workflow, /test:e2e:staging-complaint/);
const validationWorkflow = await readFile(new URL('../.github/workflows/bbk-editorial-staging-validation.yml', import.meta.url), 'utf8');
assert.match(validationWorkflow, /test:e2e:staging-complaint/);
const stagingE2e = await readFile(new URL('./test-editorial-staging-complaints.mjs', import.meta.url), 'utf8');
assert.match(stagingE2e, /const PROJECT_REF = 'xoilwpfffnhzemvftwxs'/);
assert.match(stagingE2e, /notificationStatus !== 'sent'/);
assert.match(stagingE2e, /method: 'DELETE'/);
console.log('PASS API/workflow guards: same-origin submission, dedupe key, persisted notification, staging migration, real complaint E2E, and no mandatory Resend config');
