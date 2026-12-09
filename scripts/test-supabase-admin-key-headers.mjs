import assert from 'node:assert/strict';
import { createSupabaseAdminClient } from '../lib/supabase/admin.ts';

const SUPABASE_URL = 'https://mock-project.supabase.co';
const SECRET_KEY = 'sb_secret_mock_only_not_real';
const jwt = (claims) => `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.mock_signature`;
const LEGACY_SERVICE_KEY = jwt({ role: 'service_role', ref: 'mock-project' });
const USER_JWT = jwt({
  role: 'authenticated',
  sub: 'mock-user',
  aud: 'authenticated',
  exp: Math.floor(Date.now() / 1000) + 3600,
});

function category(value) {
  if (!value) return 'absent';
  if (value === SECRET_KEY) return 'sb_secret';
  if (value === LEGACY_SERVICE_KEY) return 'legacy_service_role_jwt';
  if (value === USER_JWT) return 'user_jwt';
  return 'other';
}

function mockFetchFor(requests) {
  return async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    if (init.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    const authorization = headers.get('authorization');
    const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
    requests.push({
      path: url.pathname,
      method: init.method ?? (input instanceof Request ? input.method : 'GET'),
      apikey: category(headers.get('apikey')),
      bearer: category(bearer),
      hasAuthorization: Boolean(authorization),
    });

    if (url.pathname === '/auth/v1/user') {
      return Response.json({
        id: 'mock-user', aud: 'authenticated', role: 'authenticated',
        email: 'mock@example.test', app_metadata: {}, user_metadata: {},
      });
    }
    if (url.pathname === '/auth/v1/admin/users') {
      return Response.json({ users: [], aud: 'authenticated' });
    }
    return Response.json([]);
  };
}

async function withAdminClient(key, callback) {
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const previousFetch = globalThis.fetch;
  const requests = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = key;
  globalThis.fetch = mockFetchFor(requests);
  try {
    const client = createSupabaseAdminClient();
    await callback(client, requests);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  }
}

function oneRequest(requests, path) {
  const matches = requests.filter((request) => request.path === path);
  assert.equal(matches.length, 1, `Expected one mocked request to ${path}.`);
  const { path: requestPath, method, apikey, bearer, hasAuthorization } = matches[0];
  return { path: requestPath, method, apikey, bearer, hasAuthorization };
}

await withAdminClient(SECRET_KEY, async (client, requests) => {
  const rest = await client.from('editorial_auth_outbox').select('id').limit(0);
  assert.equal(!rest.error, true, 'secret-key REST mock request should succeed');
  assert.deepEqual(oneRequest(requests, '/rest/v1/editorial_auth_outbox'), {
    path: '/rest/v1/editorial_auth_outbox', method: 'GET', apikey: 'sb_secret',
    bearer: 'absent', hasAuthorization: false,
  });

  const auth = await client.auth.admin.listUsers();
  assert.equal(!auth.error, true, 'secret-key Auth mock request should succeed');
  assert.deepEqual(oneRequest(requests, '/auth/v1/admin/users'), {
    path: '/auth/v1/admin/users', method: 'GET', apikey: 'sb_secret',
    bearer: 'absent', hasAuthorization: false,
  });

  const storage = await client.storage.from('mock-bucket').list('mock-prefix');
  assert.equal(!storage.error, true, 'secret-key Storage mock request should succeed');
  assert.deepEqual(oneRequest(requests, '/storage/v1/object/list/mock-bucket'), {
    path: '/storage/v1/object/list/mock-bucket', method: 'POST', apikey: 'sb_secret',
    bearer: 'absent', hasAuthorization: false,
  });
});
console.log('PASS sb_secret without session: REST/Auth/Storage preserve apikey; only exact key-as-Bearer fallback is absent.');

await withAdminClient(LEGACY_SERVICE_KEY, async (client, requests) => {
  const rest = await client.from('editorial_auth_outbox').select('id').limit(0);
  assert.equal(!rest.error, true, 'legacy-key REST mock request should succeed');
  assert.deepEqual(oneRequest(requests, '/rest/v1/editorial_auth_outbox'), {
    path: '/rest/v1/editorial_auth_outbox', method: 'GET', apikey: 'legacy_service_role_jwt',
    bearer: 'legacy_service_role_jwt', hasAuthorization: true,
  });

  const auth = await client.auth.admin.listUsers();
  assert.equal(!auth.error, true, 'legacy-key Auth mock request should succeed');
  assert.equal(oneRequest(requests, '/auth/v1/admin/users').bearer, 'legacy_service_role_jwt');

  const storage = await client.storage.from('mock-bucket').list('mock-prefix');
  assert.equal(!storage.error, true, 'legacy-key Storage mock request should succeed');
  assert.equal(oneRequest(requests, '/storage/v1/object/list/mock-bucket').bearer, 'legacy_service_role_jwt');
});
console.log('PASS legacy JWT without session: REST/Auth/Storage retain the legacy Bearer behavior.');

await withAdminClient(SECRET_KEY, async (client, requests) => {
  const session = await client.auth.setSession({ access_token: USER_JWT, refresh_token: 'mock-refresh-token' });
  assert.equal(!session.error, true, 'mock user session should be accepted');
  const rest = await client.from('editorial_auth_outbox').select('id').limit(0);
  assert.equal(!rest.error, true, 'user-session REST mock request should succeed');
  const storage = await client.storage.from('mock-bucket').list('mock-prefix');
  assert.equal(!storage.error, true, 'user-session Storage mock request should succeed');

  assert.deepEqual(oneRequest(requests, '/auth/v1/user'), {
    path: '/auth/v1/user', method: 'GET', apikey: 'sb_secret',
    bearer: 'user_jwt', hasAuthorization: true,
  });
  assert.deepEqual(oneRequest(requests, '/rest/v1/editorial_auth_outbox'), {
    path: '/rest/v1/editorial_auth_outbox', method: 'GET', apikey: 'sb_secret',
    bearer: 'user_jwt', hasAuthorization: true,
  });
  assert.deepEqual(oneRequest(requests, '/storage/v1/object/list/mock-bucket'), {
    path: '/storage/v1/object/list/mock-bucket', method: 'POST', apikey: 'sb_secret',
    bearer: 'user_jwt', hasAuthorization: true,
  });
});
console.log('PASS user session: Auth/REST/Storage preserve the user JWT Bearer and the sb_secret apikey.');
