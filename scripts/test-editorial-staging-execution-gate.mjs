import assert from 'node:assert/strict';
import { assertStagingExecutionGate, STAGING_PROJECT_REF, STAGING_WORKER_NAME, OFFICIAL_GMAIL_ACCOUNT } from '../lib/editorial/staging-execution-gate.mjs';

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
    emailProvider: 'apps_script_gmail',
    emailFrom: OFFICIAL_GMAIL_ACCOUNT,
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
  emailProvider: 'apps_script_gmail',
  gmailAppsScriptUrl: 'https://script.google.com/macros/s/AKfycbx_123456789/exec',
  gmailAccount: OFFICIAL_GMAIL_ACCOUNT,
  gmailSmokeTest: { ok: true, account: OFFICIAL_GMAIL_ACCOUNT, recipient: OFFICIAL_GMAIL_ACCOUNT, messageId: 'bbk-smoke-123', testId: 'bbk-staging-12345678' },
  productionEmailDomains: ['gmail.com'],
};

const accepted = assertStagingExecutionGate(base);
assert.equal(accepted.projectRef, STAGING_PROJECT_REF);
assert.equal(accepted.workerName, STAGING_WORKER_NAME);
assert.equal(accepted.mode, 'predeploy');
assert.equal(accepted.emailProvider, 'apps_script_gmail');
assert.equal(accepted.sender, OFFICIAL_GMAIL_ACCOUNT);
const postdeploy = { ...base, mode: 'postdeploy', actualWorkerNames: [STAGING_WORKER_NAME] };
assert.equal(assertStagingExecutionGate(postdeploy).mode, 'postdeploy');
console.log('PASS exact staging project, callbacks, Gmail Apps Script endpoint/account, actual KRT-recipient smoke receipt, and pre/post-deploy modes');

for (const [label, overrides, pattern] of [
  ['wrong Supabase project', { projectRef: 'mplzoqudbzrevhehghbc', supabaseUrl: 'https://mplzoqudbzrevhehghbc.supabase.co' }, /exact approved staging project/],
  ['localhost app URL', { appUrl: 'https://localhost', stagingAppHost: 'localhost' }, /localhost/],
  ['production app host', { appUrl: 'https://bbk.krtbukitkepayang.workers.dev', stagingAppHost: 'bbk.krtbukitkepayang.workers.dev' }, /Production hostname denylist/],
  ['production runtime target', { ...postdeploy, runtimeIdentity: { ...base.runtimeIdentity, workerTargetName: 'bbk' } }, /Live application identity/],
  ['deployed email provider mismatch', { ...postdeploy, runtimeIdentity: { ...base.runtimeIdentity, emailProvider: 'smtp' } }, /Live application identity/],
  ['deployed sender mismatch', { ...postdeploy, runtimeIdentity: { ...base.runtimeIdentity, emailFrom: 'other@gmail.com' } }, /Live application identity/],
  ['production Worker despite staging label', { actualWorkerName: 'bbk' }, /Configured deployment target/],
  ['missing actual Worker', { actualWorkerName: '' }, /Configured deployment target/],
  ['postdeploy missing staging Worker', { ...postdeploy, actualWorkerNames: [] }, /Live application identity/],
  ['mixed Auth redirect hosts', { authConfig: { ...base.authConfig, uri_allow_list: [...base.authConfig.uri_allow_list, 'https://bbk.krtbukitkepayang.workers.dev/**'] } }, /allowlist/],
  ['missing callback redirect', { authConfig: { ...base.authConfig, uri_allow_list: ['https://editorial-staging.example.test/login'] } }, /allowlist/],
  ['Auth Site URL mismatch', { authConfig: { ...base.authConfig, site_url: 'https://bbk.krtbukitkepayang.workers.dev' } }, /Site URL/],
  ['unsupported email provider', { emailProvider: 'smtp' }, /Gmail Apps Script account/],
  ['wrong Gmail identity', { gmailAccount: 'someone@gmail.com' }, /approved Gmail Apps Script account/],
  ['missing actual Gmail smoke receipt', { gmailSmokeTest: null }, /Gmail Apps Script smoke delivery/],
  ['non-Gmail test recipient', { gmailSmokeTest: { ...base.gmailSmokeTest, recipient: 'other@example.test' } }, /Gmail Apps Script smoke delivery/],
  ['staging domain omitted from production denylist', { productionEmailDomains: ['example.test'] }, /must continue to include gmail.com/],
  ['wrong Apps Script host', { gmailAppsScriptUrl: 'https://example.test/macros/s/abc/exec' }, /Google Apps Script URL/],
  ['Apps Script URL with query', { gmailAppsScriptUrl: `${base.gmailAppsScriptUrl}?redirect=unsafe` }, /Google Apps Script URL/],
]) {
  assert.throws(() => assertStagingExecutionGate({ ...base, ...overrides }), pattern, label);
}
console.log('PASS staging gate rejects production, mixed, missing, localhost, unsupported email providers, wrong Gmail identity, unproven smoke test, and untrusted Apps Script URLs');
