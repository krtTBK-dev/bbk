import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performEditorialOutboxOperation } from '../lib/editorial/auth-outbox-operation.ts';

const now = Date.parse('2026-12-05T12:00:00.000Z');
const invitation = {
  id: 'a6b55b47-7722-4c40-92b9-cc434813a7a3',
  email: 'invitee@example.test',
  status: 'pending',
  expires_at: '2026-12-12T12:00:00.000Z',
};
const calls = [];
const sink = {
  async inviteUserByEmail(email, options) { calls.push({ operation: 'invite', email, options }); },
  async setLoginBanned(userId, banned) { calls.push({ operation: 'login', userId, banned }); },
};
const row = { operation: 'send_invitation', invitation_id: invitation.id, user_id: null };

await performEditorialOutboxOperation(row, invitation, sink, 'https://newsroom.example.test/', now);
assert.equal(calls.length, 1);
assert.equal(calls[0].email, invitation.email);
assert.equal(calls[0].options.redirectTo, 'https://newsroom.example.test/auth/callback?next=/onboarding');
assert.deepEqual(calls[0].options.data, { bbk_invitation_id: invitation.id });
assert.equal(Object.hasOwn(calls[0].options.data, 'role'), false, 'provider metadata must not assign an authorization role');
console.log('PASS mock Auth sink: invitation routes only to DB invitation email and carries opaque invitation ID, never a client-selected role');

for (const [label, candidate] of [
  ['expired', { ...invitation, expires_at: '2026-12-05T11:59:59.000Z' }],
  ['accepted', { ...invitation, status: 'accepted' }],
  ['cancelled', { ...invitation, status: 'cancelled' }],
  ['wrong ID', { ...invitation, id: 'b6b55b47-7722-4c40-92b9-cc434813a7a3' }],
]) {
  const before = calls.length;
  await assert.rejects(
    performEditorialOutboxOperation(row, candidate, sink, 'https://newsroom.example.test', now),
    /Invitation is absent, expired, invalid or no longer pending/,
  );
  assert.equal(calls.length, before, `${label} invitation must not reach Auth/email provider`);
  console.log(`PASS mock Auth sink: ${label} invitation rejected before provider call`);
}

await performEditorialOutboxOperation({ operation: 'disable_login', invitation_id: null, user_id: 'suspended-user' }, null, sink, 'https://newsroom.example.test', now);
await performEditorialOutboxOperation({ operation: 'enable_login', invitation_id: null, user_id: 'restored-user' }, null, sink, 'https://newsroom.example.test', now);
assert.deepEqual(calls.slice(-2), [
  { operation: 'login', userId: 'suspended-user', banned: true },
  { operation: 'login', userId: 'restored-user', banned: false },
]);
console.log('PASS mock Auth sink: suspension/termination queues ban; approved reactivation queues unban for the exact subject id');

await assert.rejects(
  performEditorialOutboxOperation({ operation: 'send_invitation', invitation_id: null, user_id: null }, invitation, sink, 'https://newsroom.example.test', now),
  /Invitation is absent/,
);
await assert.rejects(
  performEditorialOutboxOperation({ operation: 'disable_login', invitation_id: null, user_id: null }, null, sink, 'https://newsroom.example.test', now),
  /incomplete or unsupported/,
);
console.log('PASS mock Auth sink: incomplete outbox targets fail closed');
console.log('LIMITATION: this is a provider mock; it does not send email, validate a real Supabase JWT, or prove Auth ban invalidates existing access tokens.');

const callbackSource = await readFile(new URL('../app/auth/callback/route.ts', import.meta.url), 'utf8');
assert.match(callbackSource, /params\.get\('token_hash'\)/);
assert.match(callbackSource, /params\.get\('type'\)/);
assert.match(callbackSource, /auth\.verifyOtp\(\{/);
assert.match(callbackSource, /token_hash: tokenHash/);
assert.match(callbackSource, /type: otpType/);
assert.match(callbackSource, /otpType !== 'invite' && otpType !== 'magiclink' && otpType !== 'recovery'/);
assert.match(callbackSource, /otpType === 'recovery' \? '\/reset-password' : '\/onboarding'/);
assert.match(callbackSource, /exchangeCodeForSession\(code\)/);
console.log('PASS callback: invite, magic-link and recovery token_hash verification use fixed destinations; PKCE code flow remains supported');
