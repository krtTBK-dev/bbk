import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isPwnedPassword } from '../lib/security/pwned-password.ts';

const [editorSource, apiAuthSource, loginSource, mfaSource, passwordActions, proxySource, publicPortalSource, newsroomSource] = await Promise.all([
  readFile(new URL('../lib/supabase/editor.ts', import.meta.url), 'utf8'),
  readFile(new URL('../lib/supabase/editorial-api-auth.ts', import.meta.url), 'utf8'),
  readFile(new URL('../app/auth/actions.ts', import.meta.url), 'utf8'),
  readFile(new URL('../components/auth/mfa-flow.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../app/admin/page.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../proxy.ts', import.meta.url), 'utf8'),
  readFile(new URL('../app/api/public/portal-content/route.ts', import.meta.url), 'utf8'),
  readFile(new URL('../context/newsroom.tsx', import.meta.url), 'utf8'),
]);

// Known SHA-1 test vector: "password" -> 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8.
const requested = [];
const pwnedSuffix = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';
const fakeFetch = async (input, init) => {
  requested.push({ url: String(input), init });
  return new Response(`${pwnedSuffix}:100\r\n00000000000000000000000000000000000:0\r\n`, {
    status: 200,
    headers: { 'content-type': 'text/plain' },
  });
};
assert.equal(await isPwnedPassword('password', fakeFetch), true, 'known compromised password is rejected');
assert.equal(requested.length, 1);
assert.equal(requested[0].url, 'https://api.pwnedpasswords.com/range/5BAA6', 'only the five-character hash prefix is sent');
assert.equal(requested[0].init.method, 'GET');
assert.equal(requested[0].init.cache, 'no-store');
assert.equal(requested[0].init.headers['Add-Padding'], 'true');
assert.equal(requested[0].init.headers['User-Agent'], 'BBK-Newsroom-Password-Safety');
assert.ok(requested[0].init.signal, 'request has a bounded timeout');

requested.length = 0;
assert.equal(await isPwnedPassword('a-unique-long-password-for-testing', async (input, init) => {
  requested.push({ url: String(input), init });
  return new Response('00000000000000000000000000000000000:0\r\n', { status: 200 });
}), false, 'padded zero-count records are not treated as compromised');
assert.match(requested[0].url, /^https:\/\/api\.pwnedpasswords\.com\/range\/[0-9A-F]{5}$/);
await assert.rejects(
  () => isPwnedPassword('another-test-password', async () => new Response('unavailable', { status: 503 })),
  /HTTP 503/,
  'unavailable HIBP service fails closed',
);

assert.match(editorSource, /getVerifiedEditor/);
assert.match(editorSource, /identity\.status !== 'active'/);
assert.match(editorSource, /identity\.role !== 'chief_editor'/);
assert.match(editorSource, /mfa\.hasVerifiedTotp/);
assert.match(editorSource, /mfa\.currentLevel !== 'aal2'/);
assert.match(editorSource, /supabase\.auth\.mfa\.listFactors\(\)/);
assert.match(editorSource, /getAuthenticatorAssuranceLevel\(\)/);
assert.match(apiAuthSource, /getVerifiedEditor\(\)/);
assert.match(apiAuthSource, /status: 403/);
assert.match(passwordActions, /getVerifiedEditor/);
assert.match(mfaSource, /supabase\.auth\.mfa\.enroll\(/);
assert.ok(mfaSource.includes('factors?.all'), 'unverified factors must be read from listFactors.all');
assert.match(mfaSource, /supabase\.auth\.mfa\.challenge\(/);
assert.match(mfaSource, /supabase\.auth\.mfa\.verify\(/);
assert.match(mfaSource, /assurance\.currentLevel !== 'aal2'/);
assert.match(loginSource, /supabase\.auth\.mfa\.listFactors\(\)/);
assert.match(loginSource, /mfa\/(?:'\s*\+\s*)?\$\{hasVerifiedTotp\s*\?\s*'verify'\s*:\s*'setup'\}/);
const checkIndex = loginSource.indexOf('isPwnedPassword(password)');
const updateIndex = loginSource.indexOf('supabase.auth.updateUser({ password })');
assert.ok(checkIndex >= 0 && updateIndex > checkIndex, 'password compromise check runs before password update');
assert.match(loginSource, /failure = 'security-check'/, 'HIBP outages prevent password changes');

console.log('PASS: HIBP k-anonymity sends only a five-character SHA-1 prefix and ignores padded zero-count records.');
console.log('PASS: compromised passwords are rejected; HIBP failures fail closed.');
console.log('PASS: Chief Editor admin access and editorial APIs require verified TOTP and AAL2.');
console.log('PASS: login routes users through enrollment or challenge; password changes are screened before update.');

assert.equal(proxySource.includes("'/admin/:path*'"), false, 'admin page performs its own AAL2 authorization');
assert.equal(proxySource.includes("'/api/editorial/:path*'"), false, 'editorial APIs perform their own authorization without duplicate proxy getUser calls');
assert.match(publicPortalSource, /createSupabasePublicClient/);
assert.match(publicPortalSource, /public_editorial_articles/);
assert.match(publicPortalSource, /public_editorial_categories/);
assert.match(publicPortalSource, /public_site_content/);
assert.doesNotMatch(publicPortalSource, /createSupabaseServerClient|createSupabaseAdminClient/);
assert.match(newsroomSource, /mode === 'public'/, 'public portal reads only the public projection endpoint');
assert.match(newsroomSource, /mode === 'editorial'/, 'private editorial workspace uses authenticated APIs');
const bootstrapSource = await readFile(new URL('../app/api/editorial/bootstrap/route.ts', import.meta.url), 'utf8');
assert.ok(newsroomSource.includes("fetch('/api/editorial/bootstrap'"), 'Newsroom loads editor data through one authenticated bootstrap request');
assert.ok(bootstrapSource.includes('getVerifiedEditor()'), 'editorial bootstrap verifies the editor and MFA');
assert.equal((bootstrapSource.match(/getVerifiedEditor\(\)/g) ?? []).length, 1, 'editorial bootstrap performs one MFA verification');
assert.ok(bootstrapSource.includes('Promise.all('), 'editorial data reads run concurrently after authentication');
console.log('PASS: public readers use only the sanitized public projection; protected editorial routes avoid duplicate proxy authentication.');
