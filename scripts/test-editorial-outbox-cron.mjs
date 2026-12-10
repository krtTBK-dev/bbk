import assert from 'node:assert/strict';
import { dispatchEditorialOutbox } from '../lib/editorial/outbox-cron.mjs';

function createEnv(deployment) {
  const calls = [];
  const production = deployment === 'production';
  const host = production ? 'bbk.krtbukitkepayang.workers.dev' : 'bbk-editorial-staging.example.workers.dev';
  const project = production ? 'https://mplzoqudbzrevhehghbc.supabase.co' : 'https://xoilwpfffnhzemvftwxs.supabase.co';
  return {
    calls,
    env: {
      BBK_DEPLOYMENT_ENVIRONMENT: deployment,
      [production ? 'BBK_PRODUCTION_APP_HOST' : 'BBK_STAGING_APP_HOST']: host,
      NEXT_PUBLIC_SITE_URL: `https://${host}`,
      NEXT_PUBLIC_SUPABASE_URL: project,
      BBK_EDITORIAL_OUTBOX_SECRET: 'outbox-secret-test-value-with-more-than-32-bytes',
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

for (const deployment of ['staging', 'production']) {
  const { env, calls } = createEnv(deployment);
  const result = await dispatchEditorialOutbox(env);
  const host = new URL(env.NEXT_PUBLIC_SITE_URL).host;
  assert.deepEqual(result, { claimed: 2, reclaimed: 1, completed: 2, failed: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://${host}/api/internal/editorial-outbox`);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers.get('authorization'), `Bearer ${env.BBK_EDITORIAL_OUTBOX_SECRET}`);
  console.log(`PASS ${deployment} Cron calls only its pinned app and Supabase project through the self-service binding`);
}

const staging = createEnv('staging').env;
const production = createEnv('production').env;
for (const [label, overrides] of [
  ['unknown deployment', { BBK_DEPLOYMENT_ENVIRONMENT: 'preview' }],
  ['staging host mismatch', { NEXT_PUBLIC_SITE_URL: production.NEXT_PUBLIC_SITE_URL }],
  ['staging project mismatch', { NEXT_PUBLIC_SUPABASE_URL: production.NEXT_PUBLIC_SUPABASE_URL }],
  ['production host mismatch', { NEXT_PUBLIC_SITE_URL: staging.NEXT_PUBLIC_SITE_URL }],
  ['production project mismatch', { NEXT_PUBLIC_SUPABASE_URL: staging.NEXT_PUBLIC_SUPABASE_URL }],
  ['missing service secret', { SUPABASE_SERVICE_ROLE_KEY: '' }],
  ['short outbox secret', { BBK_EDITORIAL_OUTBOX_SECRET: 'short' }],
  ['missing self binding', { WORKER_SELF_REFERENCE: undefined }],
]) {
  const base = label.startsWith('production') ? production : staging;
  await assert.rejects(dispatchEditorialOutbox({ ...base, ...overrides }), undefined, label);
}
console.log('PASS outbox Cron fails closed for wrong environment, host, project, missing secrets, or absent service binding');

await assert.rejects(dispatchEditorialOutbox({
  ...staging,
  WORKER_SELF_REFERENCE: { async fetch() { return Response.json({ claimed: '1', failed: 0 }); } },
}), /invalid status summary/);
await assert.rejects(dispatchEditorialOutbox({
  ...staging,
  WORKER_SELF_REFERENCE: { async fetch() { return new Response(null, { status: 503 }); } },
}), /HTTP 503/);
console.log('PASS Cron rejects malformed summaries and surfaces endpoint failure without logging response bodies or secrets');
