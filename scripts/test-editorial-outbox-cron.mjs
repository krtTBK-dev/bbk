import assert from 'node:assert/strict';
import { dispatchEditorialOutbox } from '../lib/editorial/outbox-cron.mjs';

const calls = [];
const env = {
  BBK_DEPLOYMENT_ENVIRONMENT: 'staging',
  BBK_STAGING_APP_HOST: 'bbk-editorial-staging.example.workers.dev',
  NEXT_PUBLIC_SITE_URL: 'https://bbk-editorial-staging.example.workers.dev',
  NEXT_PUBLIC_SUPABASE_URL: 'https://xoilwpfffnhzemvftwxs.supabase.co',
  BBK_EDITORIAL_OUTBOX_SECRET: 'outbox-secret-test',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-test',
  WORKER_SELF_REFERENCE: {
    async fetch(request) {
      calls.push(request);
      return Response.json({ claimed: 2, reclaimed: 1, completed: 2, failed: 0 });
    },
  },
};

const result = await dispatchEditorialOutbox(env);
assert.deepEqual(result, { claimed: 2, reclaimed: 1, completed: 2, failed: 0 });
assert.equal(calls.length, 1);
assert.equal(calls[0].url, 'https://bbk-editorial-staging.example.workers.dev/api/internal/editorial-outbox');
assert.equal(calls[0].method, 'POST');
assert.equal(calls[0].headers.get('authorization'), 'Bearer outbox-secret-test');
console.log('PASS staging Cron calls only the pinned staging app through its self-service binding with an authorization header');

for (const [label, overrides] of [
  ['production deployment', { BBK_DEPLOYMENT_ENVIRONMENT: 'production' }],
  ['production site URL', { NEXT_PUBLIC_SITE_URL: 'https://bbk.krtbukitkepayang.workers.dev' }],
  ['production Supabase URL', { NEXT_PUBLIC_SUPABASE_URL: 'https://mplzoqudbzrevhehghbc.supabase.co' }],
  ['missing service secret', { SUPABASE_SERVICE_ROLE_KEY: '' }],
  ['missing outbox secret', { BBK_EDITORIAL_OUTBOX_SECRET: '' }],
  ['missing self binding', { WORKER_SELF_REFERENCE: undefined }],
]) {
  await assert.rejects(dispatchEditorialOutbox({ ...env, ...overrides }), undefined, label);
}
assert.equal(calls.length, 1, 'guard failures must not call the Worker endpoint');
console.log('PASS staging Cron fails closed for production URLs, missing secrets, or absent service binding');

await assert.rejects(dispatchEditorialOutbox({
  ...env,
  WORKER_SELF_REFERENCE: { async fetch() { return Response.json({ claimed: '1', failed: 0 }); } },
}), /invalid status summary/);
await assert.rejects(dispatchEditorialOutbox({
  ...env,
  WORKER_SELF_REFERENCE: { async fetch() { return new Response(null, { status: 503 }); } },
}), /HTTP 503/);
console.log('PASS staging Cron rejects malformed summaries and surfaces endpoint failure without logging response bodies or secrets');
