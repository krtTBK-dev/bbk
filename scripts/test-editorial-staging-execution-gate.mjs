import assert from 'node:assert/strict';
import { assertStagingExecutionGate, STAGING_PROJECT_REF, STAGING_WORKER_NAME } from '../lib/editorial/staging-execution-gate.mjs';

const base = {
  mode: 'predeploy', appUrl: 'https://editorial-staging.example.test', stagingAppHost: 'editorial-staging.example.test',
  productionAppHosts: ['bbk.krtbukitkepayang.workers.dev', 'news.custom-domain.example'],
  supabaseUrl: `https://${STAGING_PROJECT_REF}.supabase.co`, projectRef: STAGING_PROJECT_REF,
  workerEnvironment: 'staging', expectedWorkerName: STAGING_WORKER_NAME, actualWorkerName: STAGING_WORKER_NAME,
  actualWorkerNames: [STAGING_WORKER_NAME],
  authConfig: { site_url: 'https://editorial-staging.example.test', uri_allow_list: [
    'https://editorial-staging.example.test/auth/callback',
    'https://editorial-staging.example.test/auth/callback?next=/reset-password',
  ] },
  authRedirectUri: 'https://editorial-staging.example.test/auth/callback',
  runtimeIdentity: { projectRef: STAGING_PROJECT_REF, canonicalHost: 'editorial-staging.example.test',
    requestHost: 'editorial-staging.example.test', deploymentEnvironment: 'staging', workerTargetName: STAGING_WORKER_NAME },
};
const accepted = assertStagingExecutionGate(base);
assert.equal(accepted.projectRef, STAGING_PROJECT_REF);
assert.equal(accepted.workerName, STAGING_WORKER_NAME);
assert.equal(accepted.mode, 'predeploy');
assert.equal(assertStagingExecutionGate({ ...base, mode: 'postdeploy' }).mode, 'postdeploy');
console.log('PASS staging gate: exact non-production Supabase project, HTTPS host, Auth callbacks and dedicated Worker identity; no email provider dependency');
for (const [label, overrides, pattern] of [
  ['wrong Supabase project', { projectRef: 'mplzoqudbzrevhehghbc', supabaseUrl: 'https://mplzoqudbzrevhehghbc.supabase.co' }, /exact approved staging project/],
  ['localhost app URL', { appUrl: 'https://localhost', stagingAppHost: 'localhost' }, /localhost/],
  ['production app host', { appUrl: 'https://bbk.krtbukitkepayang.workers.dev', stagingAppHost: 'bbk.krtbukitkepayang.workers.dev' }, /Production hostname denylist/],
  ['production runtime target', { mode: 'postdeploy', runtimeIdentity: { ...base.runtimeIdentity, workerTargetName: 'bbk' } }, /Live application identity/],
  ['production Worker despite staging label', { actualWorkerName: 'bbk' }, /dedicated staging Worker/],
  ['missing actual Worker', { actualWorkerName: '' }, /dedicated staging Worker/],
  ['postdeploy missing staging Worker', { mode: 'postdeploy', actualWorkerNames: [] }, /Live application identity/],
  ['mixed Auth redirect hosts', { authConfig: { ...base.authConfig, uri_allow_list: [...base.authConfig.uri_allow_list, 'https://bbk.krtbukitkepayang.workers.dev/**'] } }, /allowlist/],
  ['missing callback redirect', { authConfig: { ...base.authConfig, uri_allow_list: ['https://editorial-staging.example.test/login'] } }, /allowlist/],
  ['Auth Site URL mismatch', { authConfig: { ...base.authConfig, site_url: 'https://bbk.krtbukitkepayang.workers.dev' } }, /Site URL/],
]) assert.throws(() => assertStagingExecutionGate({ ...base, ...overrides }), pattern, label);
console.log('PASS staging guard rejects wrong project, production, localhost, mixed Auth redirects and non-staging Worker targets');
