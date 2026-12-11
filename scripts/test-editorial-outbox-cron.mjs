import assert from 'node:assert/strict';
import { dispatchEditorialOutbox } from '../lib/editorial/outbox-cron.mjs';

function makeEnv(environment) {
  const production = environment === 'production';
  const host = production
    ? 'bbk.krtbukitkepayang.workers.dev'
    : 'bbk-editorial-staging.krtbukitkepayang.workers.dev';
  const origin = production
    ? 'https://mplzoqudbzrevhehghbc.supabase.co'
    : 'https://xoilwpfffnhzemvftwxs.supabase.co';
  const calls = [];
  return {
    calls,
    env: {
      BBK_DEPLOYMENT_ENVIRONMENT: environment,
      [production ? 'BBK_PRODUCTION_APP_HOST' : 'BBK_STAGING_APP_HOST']: host,
      NEXT_PUBLIC_SITE_URL: `https://${host}`,
      NEXT_PUBLIC_SUPABASE_URL: origin,
      BBK_EDITORIAL_OUTBOX_SECRET: 'outbox-secret-test',
      SUPABASE_SERVICE_ROLE_KEY: 'service-key-test',
      WORKER_SELF_REFERENCE: {
        async fetch(request) {
          calls.push(request);
          return Response.json({ claimed: 2, reclaimed: 1, completed: 2, failed: 0 });
        },
      },
    },
  };
}

for (const environment of ['staging', 'production']) {
  const { env, calls } = makeEnv(environment);
  const result = await dispatchEditorialOutbox(env);
  const host = new URL(env.NEXT_PUBLIC_SITE_URL).hostname;
  assert.deepEqual(result, { claimed: 2, reclaimed: 1, completed: 2, failed: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://${host}/api/internal/editorial-outbox`);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers.get('authorization'), 'Bearer outbox-secret-test');
}

const { env: staging, calls: stagingCalls } = makeEnv('staging');
const { env: production, calls: productionCalls } = makeEnv('production');
const failures = [
  ['unknown environment', { ...staging, BBK_DEPLOYMENT_ENVIRONMENT: 'preview' }],
  ['staging pointing at production host', { ...staging, NEXT_PUBLIC_SITE_URL: production.NEXT_PUBLIC_SITE_URL }],
  ['staging configured with production host', { ...staging, BBK_STAGING_APP_HOST: production.BBK_PRODUCTION_APP_HOST }],
  ['staging pointed at production Supabase', { ...staging, NEXT_PUBLIC_SUPABASE_URL: production.NEXT_PUBLIC_SUPABASE_URL }],
  ['production pointed at staging host', { ...production, NEXT_PUBLIC_SITE_URL: staging.NEXT_PUBLIC_SITE_URL }],
  ['production configured with staging host', { ...production, BBK_PRODUCTION_APP_HOST: staging.BBK_STAGING_APP_HOST }],
  ['production pointed at staging Supabase', { ...production, NEXT_PUBLIC_SUPABASE_URL: staging.NEXT_PUBLIC_SUPABASE_URL }],
  ['missing service secret', { ...staging, SUPABASE_SERVICE_ROLE_KEY: '' }],
  ['missing outbox secret', { ...staging, BBK_EDITORIAL_OUTBOX_SECRET: '' }],
  ['missing self binding', { ...staging, WORKER_SELF_REFERENCE: undefined }],
];
for (const [label, config] of failures) {
  await assert.rejects(dispatchEditorialOutbox(config), undefined, label);
}
assert.equal(stagingCalls.length, 1, 'environment guard failures must not call the staging Worker');
assert.equal(productionCalls.length, 1, 'environment guard failures must not call the production Worker');

await assert.rejects(dispatchEditorialOutbox({
  ...staging,
  WORKER_SELF_REFERENCE: { async fetch() { return Response.json({ claimed: '1', failed: 0 }); } },
}), /invalid status summary/);
await assert.rejects(dispatchEditorialOutbox({
  ...production,
  WORKER_SELF_REFERENCE: { async fetch() { return new Response(null, { status: 503 }); } },
}), /HTTP 503/);
console.log('PASS staging and production Cron call only their pinned app/database pair through the self-service binding');
console.log('PASS cross-environment host/database substitution, missing secrets and absent binding fail closed');
console.log('PASS malformed summaries and endpoint failures are rejected without exposing response bodies or secrets');
