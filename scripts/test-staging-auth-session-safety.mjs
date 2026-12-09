import assert from 'node:assert/strict';
import { revokeStagingTestAccountSessions } from './staging-auth-session-safety.mjs';

const originalFetch = globalThis.fetch;
const calls = [];
let currentRole = '';
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  calls.push({ url, init });
  if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
    const identity = JSON.parse(init.body);
    currentRole = identity.email.split('@')[0];
    return new Response(JSON.stringify({
      access_token: `synthetic-access-${currentRole}`,
      refresh_token: `synthetic-refresh-${currentRole}`,
      user: { email: identity.email },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
  if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
    return new Response(JSON.stringify({ code: 'refresh_token_not_found' }), {
      status: 400, headers: { 'content-type': 'application/json' },
    });
  }
  throw new Error('Unexpected request in session-safety test.');
};

try {
  const roles = await revokeStagingTestAccountSessions({
    supabaseUrl: 'https://xoilwpfffnhzemvftwxs.supabase.co',
    projectRef: 'xoilwpfffnhzemvftwxs',
    anonKey: 'synthetic-publishable-key',
    accounts: [
      { role: 'chief_editor', email: 'chief-test@staging.invalid', password: 'synthetic-test-password' },
      { role: 'assistant_chief_editor', email: 'assistant-test@staging.invalid', password: 'synthetic-test-password' },
      { role: 'journalist', email: 'journalist-test@staging.invalid', password: 'synthetic-test-password' },
    ],
  });
  assert.deepEqual(roles, ['chief_editor', 'assistant_chief_editor', 'journalist']);
  assert.equal(calls.length, 9, 'each role should have login, global logout, and old-refresh verification');
  assert.equal(calls.filter(({ url }) => url.pathname === '/auth/v1/logout' && url.searchParams.get('scope') === 'global').length, 3);
  assert.equal(calls.filter(({ url }) => url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token').length, 3);
  assert.ok(calls.every(({ url }) => url.hostname === 'xoilwpfffnhzemvftwxs.supabase.co'));

  const beforeUnsafeTarget = calls.length;
  await assert.rejects(() => revokeStagingTestAccountSessions({
    supabaseUrl: 'https://mplzoqudbzrevhehghbc.supabase.co',
    projectRef: 'mplzoqudbzrevhehghbc',
    anonKey: 'synthetic-publishable-key',
    accounts: [{ role: 'chief_editor', email: 'chief-test@staging.invalid', password: 'synthetic-test-password' }],
  }), /exact staging project guard failed/);
  assert.equal(calls.length, beforeUnsafeTarget, 'production guard must fail before any request');
  await assert.rejects(() => revokeStagingTestAccountSessions({
    supabaseUrl: 'https://xoilwpfffnhzemvftwxs.supabase.co',
    projectRef: 'xoilwpfffnhzemvftwxs',
    anonKey: 'synthetic-publishable-key',
    accounts: [{ role: 'chief_editor', email: 'krtbukitkepayang@gmail.com', password: 'synthetic-test-password' }],
  }), /test account list is invalid/);
  assert.equal(calls.length, beforeUnsafeTarget, 'production identity guard must fail before any request');
  console.log('PASS: staging-only global session revocation sequence and old-refresh rejection; production target/identity guards fail closed.');
} finally {
  globalThis.fetch = originalFetch;
}
