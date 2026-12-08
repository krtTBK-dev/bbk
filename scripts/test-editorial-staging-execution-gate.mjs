import assert from 'node:assert/strict';
import { assertStagingExecutionGate, STAGING_PROJECT_REF, STAGING_WORKER_NAME } from '../lib/editorial/staging-execution-gate.mjs';

const base = {
  mode: 'predeploy',
  appUrl: 'https://editorial-staging.example.test',
  stagingAppHost: 'editorial-staging.example.test',
  productionAppHosts: ['bbk.krtbukitkepayang.workers.dev', 'news.custom-domain.example'],
  supabaseUrl: `https://${STAGING_PROJECT_REF}.supabase.co`,
  projectRef: STAGING_PROJECT_REF,
  runtimeIdentity: {
    projectRef: STAGING_PROJECT_REF,
    canonicalHost: 'editorial-staging.example.test',
    requestHost: 'editorial-staging.example.test',
    deploymentEnvironment: 'staging',
    workerTargetName: STAGING_WORKER_NAME,
    emailProvider: 'resend',
    emailFrom: 'BBK Staging <editorial@staging-mail.example.test>',
  },
  workerEnvironment: 'staging',
  expectedWorkerName: STAGING_WORKER_NAME,
  actualWorkerName: STAGING_WORKER_NAME,
  actualWorkerNames: [STAGING_WORKER_NAME],
  authConfig: {
    site_url: 'https://editorial-staging.example.test',
    uri_allow_list: [
      'https://editorial-staging.example.test/auth/callback',
      'https://editorial-staging.example.test/auth/callback?next=/reset-password',
    ],
  },
  authRedirectUri: 'https://editorial-staging.example.test/auth/callback',
  emailProvider: 'resend',
  emailApiKey: 're_staging_key_for_guard_test',
  emailFrom: 'BBK Staging <editorial@staging-mail.example.test>',
  expectedStagingEmailFrom: 'BBK Staging <editorial@staging-mail.example.test>',
  expectedStagingEmailDomain: 'staging-mail.example.test',
  productionEmailDomains: ['bbk.krtbukitkepayang.com'],
  verifiedEmailDomains: [{ name: 'staging-mail.example.test', status: 'verified' }],
};

const accepted = assertStagingExecutionGate(base);
assert.equal(accepted.projectRef, STAGING_PROJECT_REF);
assert.equal(accepted.workerName, STAGING_WORKER_NAME);
assert.equal(accepted.mode, 'predeploy');
const postdeploy = { ...base, mode: 'postdeploy', actualWorkerNames: [STAGING_WORKER_NAME] };
assert.equal(assertStagingExecutionGate(postdeploy).mode, 'postdeploy');
console.log('PASS exact staging project, HTTPS app origin, exact Auth callbacks, verified sender, and pre/post-deploy gate modes');

for (const [label, overrides, pattern] of [
  ['wrong Supabase project', { projectRef: 'mplzoqudbzrevhehghbc', supabaseUrl: 'https://mplzoqudbzrevhehghbc.supabase.co' }, /exact approved staging project/],
  ['localhost app URL', { appUrl: 'https://localhost', stagingAppHost: 'localhost' }, /localhost/],
  ['production app host', { appUrl: 'https://bbk.krtbukitkepayang.workers.dev', stagingAppHost: 'bbk.krtbukitkepayang.workers.dev' }, /Production hostname denylist/],
  ['production runtime target', { ...postdeploy, runtimeIdentity: { ...base.runtimeIdentity, workerTargetName: 'bbk' } }, /Live application identity/],
  ['deployed email provider mismatch', { ...postdeploy, runtimeIdentity: { ...base.runtimeIdentity, emailProvider: 'unknown' } }, /Live application identity/],
  ['deployed sender mismatch', { ...postdeploy, runtimeIdentity: { ...base.runtimeIdentity, emailFrom: 'news@bbk.krtbukitkepayang.com' } }, /Live application identity/],
  ['production Worker despite staging label', { actualWorkerName: 'bbk' }, /Configured deployment target/],
  ['missing actual Worker', { actualWorkerName: '' }, /Configured deployment target/],
  ['postdeploy missing staging Worker', { ...postdeploy, actualWorkerNames: [] }, /Live application identity/],
  ['mixed Auth redirect hosts', { authConfig: { ...base.authConfig, uri_allow_list: [...base.authConfig.uri_allow_list, 'https://bbk.krtbukitkepayang.workers.dev/**'] } }, /allowlist/],
  ['missing callback redirect', { authConfig: { ...base.authConfig, uri_allow_list: ['https://editorial-staging.example.test/login'] } }, /allowlist/],
  ['Auth Site URL mismatch', { authConfig: { ...base.authConfig, site_url: 'https://bbk.krtbukitkepayang.workers.dev' } }, /Site URL/],
  ['staging sender mismatch', { emailFrom: 'BBK <newsroom@bbk.krtbukitkepayang.com>' }, /sender does not match/],
  ['unverified provider domain', { verifiedEmailDomains: [{ name: 'staging-mail.example.test', status: 'pending' }] }, /not verified/],
  ['missing provider key', { emailApiKey: '' }, /sender does not match/],
  ['missing production-domain denylist', { productionEmailDomains: [] }, /Production email domain denylist/],
  ['production domain listed as staging sender', { expectedStagingEmailDomain: 'bbk.krtbukitkepayang.com', emailFrom: 'BBK <newsroom@bbk.krtbukitkepayang.com>', expectedStagingEmailFrom: 'BBK <newsroom@bbk.krtbukitkepayang.com>', verifiedEmailDomains: [{ name: 'bbk.krtbukitkepayang.com', status: 'verified' }] }, /sender does not match/],
]) {
  assert.throws(() => assertStagingExecutionGate({ ...base, ...overrides }), pattern, label);
}
console.log('PASS staging gate rejects production, mixed, missing, localhost, unverified-sender and wrong-worker configuration');
