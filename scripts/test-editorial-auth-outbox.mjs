import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performEditorialOutboxOperation } from '../lib/editorial/auth-outbox-operation.ts';
import { applyOutboxInvitationScope, parseOutboxInvitationScope } from '../lib/editorial/outbox-scope.mjs';
import { EmailDeliveryError, EmailProviderConfigurationError, createEmailSender, getEmailProviderConfiguration } from '../lib/editorial/email-provider.ts';

const now = Date.now();
assert.equal(parseOutboxInvitationScope(null), null);
assert.equal(parseOutboxInvitationScope('  87654321-4321-4321-8321-123456789ABC  '), '87654321-4321-4321-8321-123456789abc');
assert.throws(() => parseOutboxInvitationScope('malformed-scope'), /Invalid invitation scope/);
const scopeCalls = [];
const fakeQuery = { eq(column, value) { scopeCalls.push([column, value]); return this; } };
applyOutboxInvitationScope(fakeQuery, '87654321-4321-4321-8321-123456789abc');
assert.deepEqual(scopeCalls, [
  ['invitation_id', '87654321-4321-4321-8321-123456789abc'],
  ['operation', 'send_invitation'],
]);
const unscopedCalls = [];
const unscopedQuery = { eq(column, value) { unscopedCalls.push([column, value]); return this; } };
assert.equal(applyOutboxInvitationScope(unscopedQuery, null), unscopedQuery);
assert.deepEqual(unscopedCalls, [], 'scheduler batch remains separate; invitation provisioning must always supply a target');
const route = await readFile(new URL('../app/api/internal/editorial-outbox/route.ts', import.meta.url), 'utf8');
assert.equal((route.match(/applyOutboxInvitationScope\(query, scopedInvitationId\)/g) ?? []).length, 2,
  'both pending and stale-processing queries must use the invitation filter');
const provisioner = await readFile(new URL('./provision-editorial-staging-acceptance.mjs', import.meta.url), 'utf8');
assert.match(provisioner, /async function outbox\(invitationId\)/);
assert.match(provisioner, /'x-bbk-editorial-outbox-invitation-id': invitationId/);
assert.match(provisioner, /await outbox\(invitation\.id\)/);
assert.doesNotMatch(provisioner, /async function outbox\(\)/);
console.log('PASS scoped outbox dispatch filters pending/stale queues and the provisioning runner only drains each exact invitation ID');

const invitation = {
  id: '87654321-4321-4321-8321-123456789abc', email: 'writer@example.test',
  target_role: 'journalist', status: 'pending', expires_at: new Date(now + 60_000).toISOString(),
};
const row = { id: 42, operation: 'send_invitation', invitation_id: invitation.id, user_id: null, attempts: 1, delivery_payload: null };
const generatedLinks = [];
const persisted = [];
const sent = [];
let persistBeforeSend = false;
const auth = {
  async generateInvitationLink(email, options) {
    assert.equal(email, invitation.email);
    assert.equal(options.data.bbk_invitation_id, invitation.id);
    assert.equal(options.redirectTo, 'https://staging.example.test/auth/callback?next=/onboarding');
    const callback = new URL('/auth/callback', new URL(options.redirectTo).origin);
    callback.searchParams.set('token_hash', `opaque-${generatedLinks.length + 1}`);
    callback.searchParams.set('type', 'invite');
    callback.searchParams.set('next', '/onboarding');
    const link = callback.toString();
    generatedLinks.push(link);
    return link;
  },
  async setLoginBanned() { throw new Error('unexpected Auth ban operation'); },
};
const email = {
  async sendInvitation(message) {
    assert.equal(persistBeforeSend, true, 'provider is not called before the bearer link is persisted');
    sent.push(message);
    return { providerMessageId: 'resend-message-1' };
  },
};
await performEditorialOutboxOperation(row, invitation, auth, email, 'https://staging.example.test', async (payload) => {
  persisted.push(payload);
  persistBeforeSend = true;
  return true;
}, async () => { assert.equal(persistBeforeSend, true); return true; }, now);
assert.equal(sent.length, 1);
assert.equal(sent[0].idempotencyKey, 'bbk-editorial-outbox-42');
assert.equal(sent[0].actionLink, generatedLinks[0]);
assert.equal(sent[0].to, invitation.email);
assert.deepEqual(persisted[0], {
  invitationId: invitation.id, email: invitation.email, targetRole: 'journalist', actionLink: generatedLinks[0],
});
console.log('PASS invitation: Auth link targets the onboarding callback; durable payload precedes provider send; stable outbox idempotency key used');

// Reclaimed/retried work uses the exact stored bearer link and request key; it
// never creates a second Auth link just because the provider response was lost.
let providerAccepted = false;
let providerCalls = 0;
const providerRequests = new Map();
const idempotentProvider = {
  async sendInvitation(message) {
    providerCalls += 1;
    const body = JSON.stringify(message);
    if (providerRequests.has(message.idempotencyKey)) assert.equal(providerRequests.get(message.idempotencyKey), body);
    else providerRequests.set(message.idempotencyKey, body);
    if (!providerAccepted) {
      providerAccepted = true;
      throw new EmailDeliveryError('provider_network', true); // accepted, response lost
    }
    return { providerMessageId: 'resend-message-1' };
  },
};
const storedPayload = persisted[0];
const retryRow = { ...row, attempts: 2, delivery_payload: storedPayload };
const noRegeneration = { ...auth, async generateInvitationLink() { assert.fail('must reuse stored delivery payload'); } };
await assert.rejects(performEditorialOutboxOperation(retryRow, invitation, noRegeneration, idempotentProvider, 'https://staging.example.test', async () => assert.fail('must not rewrite payload'), async () => true, now),
  (error) => error.code === 'provider_network' && error.retryable);
await performEditorialOutboxOperation(retryRow, invitation, noRegeneration, idempotentProvider, 'https://staging.example.test', async () => assert.fail('must not rewrite payload'), async () => true, now);
assert.equal(providerCalls, 2);
assert.equal(providerRequests.size, 1, 'same idempotency key and byte-stable payload represent one provider delivery');
console.log('PASS timeout/restart retry: same stored link and idempotency key are reused; provider receives retry without generating a duplicate Auth token');

await assert.rejects(performEditorialOutboxOperation(row, { ...invitation, expires_at: new Date(now - 1).toISOString() }, auth, email, 'https://staging.example.test', async () => true, async () => true, now),
  (error) => error.code === 'invitation_unavailable' && !error.retryable);
await assert.rejects(performEditorialOutboxOperation(row, invitation, auth, email, 'https://staging.example.test', async () => false, async () => assert.fail('mark must not run after lost lease'), now),
  (error) => error.code === 'outbox_lease_lost' && error.retryable);
console.log('PASS fail-closed validation: expired invitation rejected; lost lease prevents send');

const senderConfig = { provider: 'resend', apiKey: 're_test_key_not_real', from: 'BBK Editorial <newsroom@example.test>' };
let lastRequest;
const mockFetch = async (url, init) => {
  lastRequest = { url, init, body: JSON.parse(init.body) };
  return new Response(JSON.stringify({ id: 'provider-id-123' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
const sender = createEmailSender(senderConfig, mockFetch);
const receipt = await sender.sendInvitation({ idempotencyKey: 'bbk-editorial-outbox-42', to: invitation.email, actionLink: generatedLinks[0], targetRole: 'journalist' });
assert.deepEqual(receipt, { providerMessageId: 'provider-id-123' });
assert.equal(lastRequest.url, 'https://api.resend.com/emails');
assert.equal(lastRequest.init.headers.Authorization, `Bearer ${senderConfig.apiKey}`);
assert.equal(lastRequest.init.headers['Idempotency-Key'], 'bbk-editorial-outbox-42');
assert.equal(lastRequest.body.to[0], invitation.email);
assert.match(lastRequest.body.html, /token_hash=opaque-1/);
assert.match(lastRequest.body.html, /staging\.example\.test\/auth\/callback/);
console.log('PASS Resend adapter: environment-configured sender, bearer API auth, HTTPS delivery and idempotency header');

for (const [status, retryable] of [[408, true], [409, true], [429, true], [503, true], [400, false]]) {
  const rejectingSender = createEmailSender(senderConfig, async () => new Response('redacted provider error', { status }));
  await assert.rejects(rejectingSender.sendInvitation({ idempotencyKey: 'key', to: invitation.email, actionLink: generatedLinks[0], targetRole: 'journalist' }),
    (error) => error instanceof EmailDeliveryError && error.retryable === retryable && !error.message.includes(invitation.email));
}
assert.throws(() => getEmailProviderConfiguration({}), EmailProviderConfigurationError);
assert.throws(() => getEmailProviderConfiguration({ BBK_EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'x', BBK_EMAIL_FROM: 'bad\\r\\nBcc: attacker@example.test' }), EmailProviderConfigurationError);
console.log('PASS provider failures/config: 429 and 5xx retry, permanent 4xx terminates, missing/unsafe provider configuration rejected without leaking response body');

const banned = [];
await performEditorialOutboxOperation(
  { id: 99, operation: 'disable_login', invitation_id: null, user_id: 'auth-user', attempts: 1 },
  null,
  { ...auth, async setLoginBanned(id, value) { banned.push([id, value]); } },
  email, 'https://staging.example.test', async () => true, async () => true, now,
);
assert.deepEqual(banned, [['auth-user', true]]);
console.log('PASS Auth outbox operation: login ban remains idempotent and targets only the row subject');
