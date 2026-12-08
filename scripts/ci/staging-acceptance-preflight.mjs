import { randomUUID } from 'node:crypto';
import { assertStagingExecutionGate, OFFICIAL_GMAIL_ACCOUNT, STAGING_PROJECT_REF, STAGING_WORKER_NAME } from '../../lib/editorial/staging-execution-gate.mjs';
import { createEmailSender, getEmailProviderConfiguration, EmailDeliveryError } from '../../lib/editorial/email-provider.ts';

const APPROVAL = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';
const PRODUCTION_IDENTITY = 'krtbukitkepayang@gmail.com';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lHcAAAAASUVORK5CYII=', 'base64');

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required staging configuration: ${name}`);
  return value;
}
function pass(message) { console.log(`PASS: ${message}`); }
function fail(message) { throw new Error(message); }
function parseJsonOrNull(text) { try { return text ? JSON.parse(text) : null; } catch { return null; } }
function decodeJwtClaims(key) {
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try { return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); }
  catch { return null; }
}
function assertKeyClaims(key, role, label) {
  const claims = decodeJwtClaims(key);
  if (!claims) return;
  if (claims.role && claims.role !== role) fail(`${label} does not carry the expected staging API role.`);
  const ref = claims.ref ?? claims.project_ref;
  if (ref && ref !== STAGING_PROJECT_REF) fail(`${label} is not bound to the expected staging project.`);
}
async function safeFetch(url, options, label) {
  let response;
  try { response = await fetch(url, { ...options, signal: options?.signal ?? AbortSignal.timeout(20_000) }); }
  catch { fail(`${label} request failed; values and response bodies were withheld.`); }
  const text = await response.text();
  return { response, body: parseJsonOrNull(text) };
}

const appUrl = required('BBK_STAGING_APP_URL');
const stagingAppHost = required('BBK_STAGING_APP_HOST');
const productionAppHosts = required('BBK_PRODUCTION_APP_HOSTS').split(',');
const productionEmailDomains = required('BBK_PRODUCTION_EMAIL_DOMAINS').split(',');
const supabaseUrl = required('BBK_STAGING_SUPABASE_URL');
const anonKey = required('BBK_STAGING_SUPABASE_ANON_KEY');
const serviceRoleKey = required('BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY');
const managementToken = required('BBK_STAGING_SUPABASE_ACCESS_TOKEN');
const mutationApproval = required('BBK_STAGING_MUTATION_APPROVAL');
const cloudflareToken = required('BBK_STAGING_CLOUDFLARE_API_TOKEN');
const cloudflareAccountId = required('BBK_STAGING_CLOUDFLARE_ACCOUNT_ID');
const outboxSecret = required('BBK_STAGING_EDITORIAL_OUTBOX_SECRET');
const bootstrapSecret = required('BBK_STAGING_INITIAL_CHIEF_BOOTSTRAP_SECRET');
const operatorSecret = required('BBK_STAGING_EDITORIAL_OPERATOR_SECRET');
const gmailAppsScriptUrl = required('BBK_STAGING_GMAIL_APPS_SCRIPT_URL');
const gmailAppsScriptSecret = required('BBK_STAGING_GMAIL_APPS_SCRIPT_SECRET');
const emailProvider = required('BBK_EMAIL_PROVIDER').toLowerCase();
const people = [
  { role: 'chief_editor', email: required('BBK_STAGING_CHIEF_TEST_EMAIL'), password: required('BBK_STAGING_CHIEF_TEST_PASSWORD') },
  { role: 'assistant_chief_editor', email: required('BBK_STAGING_ASSISTANT_TEST_EMAIL'), password: required('BBK_STAGING_ASSISTANT_TEST_PASSWORD') },
  { role: 'journalist', email: required('BBK_STAGING_JOURNALIST_TEST_EMAIL'), password: required('BBK_STAGING_JOURNALIST_TEST_PASSWORD') },
];

if (mutationApproval !== APPROVAL) fail('Explicit staging test-data mutation approval is missing or incorrect.');
if (supabaseUrl !== `https://${STAGING_PROJECT_REF}.supabase.co`) fail('Supabase URL is not the exact staging project origin.');
if (new Set(people.map((person) => person.email.trim().toLowerCase())).size !== people.length
    || people.some((person) => person.email.trim().toLowerCase() === PRODUCTION_IDENTITY)) {
  fail('Editorial test identities must be distinct staging-only accounts.');
}
for (const secret of [outboxSecret, bootstrapSecret, operatorSecret]) {
  if (Buffer.byteLength(secret, 'utf8') < 32) fail('An internal staging worker secret is shorter than 32 bytes.');
}
if (new Set([outboxSecret, bootstrapSecret, operatorSecret]).size !== 3) fail('Internal staging secrets must be distinct.');
if (emailProvider !== 'apps_script_gmail') fail('Staging notifications must use the Gmail Apps Script adapter.');
if (Buffer.byteLength(gmailAppsScriptSecret, 'utf8') < 32) fail('Gmail Apps Script shared secret is shorter than 32 bytes.');
if (gmailAppsScriptSecret === serviceRoleKey || gmailAppsScriptSecret === anonKey) fail('Gmail and Supabase credentials must be separate secrets.');
const gmailConfiguration = getEmailProviderConfiguration({
  ...process.env,
  BBK_EMAIL_PROVIDER: emailProvider,
  BBK_GMAIL_APPS_SCRIPT_URL: gmailAppsScriptUrl,
  BBK_GMAIL_APPS_SCRIPT_SECRET: gmailAppsScriptSecret,
});
if (gmailConfiguration.provider !== 'apps_script_gmail') fail('Gmail Apps Script configuration did not resolve to the approved provider.');
assertKeyClaims(anonKey, 'anon', 'Staging publishable/anon key');
assertKeyClaims(serviceRoleKey, 'service_role', 'Staging service-role key');

const gateConfig = {
  mode: 'predeploy', appUrl, stagingAppHost,
  supabaseUrl, projectRef: STAGING_PROJECT_REF,
  productionAppHosts,
  workerEnvironment: 'staging', expectedWorkerName: STAGING_WORKER_NAME, actualWorkerName: STAGING_WORKER_NAME,
  authRedirectUri: `${new URL(appUrl).origin}/auth/callback`,
  emailProvider,
  gmailAppsScriptUrl,
  gmailAccount: OFFICIAL_GMAIL_ACCOUNT,
  productionEmailDomains,
};

// Confirm the exact account, active token, and already-deployed staging script without writes.
const cfVerify = await safeFetch('https://api.cloudflare.com/client/v4/user/tokens/verify', {
  headers: { Authorization: `Bearer ${cloudflareToken}` },
}, 'Cloudflare token verification');
if (!cfVerify.response.ok || cfVerify.body?.success !== true || cfVerify.body?.result?.status !== 'active') {
  fail('Cloudflare staging API token is invalid or inactive.');
}
const cfAccount = await safeFetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccountId)}`, {
  headers: { Authorization: `Bearer ${cloudflareToken}` },
}, 'Cloudflare account verification');
if (!cfAccount.response.ok || cfAccount.body?.success !== true || cfAccount.body?.result?.id !== cloudflareAccountId) {
  fail('Cloudflare account ID does not match the authorized staging account.');
}
const cfWorker = await safeFetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccountId)}/workers/scripts/${STAGING_WORKER_NAME}`, {
  headers: { Authorization: `Bearer ${cloudflareToken}` },
}, 'Cloudflare staging Worker verification');
if (!cfWorker.response.ok || cfWorker.body?.success !== true) fail('The dedicated staging Worker is not visible to the staging Cloudflare credentials.');
pass('Cloudflare token/account and dedicated staging Worker identity; details withheld');

// Read the live Supabase Auth configuration through the project's Management API.
const authConfigResult = await safeFetch(`https://api.supabase.com/v1/projects/${STAGING_PROJECT_REF}/config/auth`, {
  headers: { Authorization: `Bearer ${managementToken}`, Accept: 'application/json' },
}, 'Supabase Auth configuration preflight');
if (!authConfigResult.response.ok || !authConfigResult.body) fail(`Supabase Auth configuration preflight failed (HTTP ${authConfigResult.response.status}).`);
const authConfig = authConfigResult.body;
if (authConfig.disable_signup !== true || authConfig.external_email_enabled !== true || authConfig.mailer_autoconfirm !== false) {
  fail('Staging Auth signup/email confirmation settings do not match the closed-signup acceptance policy.');
}

// Sender preflight is intentionally a real Apps Script/Gmail delivery, not a mocked provider check.
// It is performed after the read-only configuration, identity and Storage policy checks below.

// Validate both API keys against this project using non-mutating, zero-row reads.
const anonProbe = await safeFetch(`${supabaseUrl}/rest/v1/public_editorial_categories?select=id&limit=0`, {
  headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
}, 'Staging anon-key project probe');
if (!anonProbe.response.ok || !Array.isArray(anonProbe.body)) fail('Staging anon key was not accepted by the expected project.');
const serviceProbe = await safeFetch(`${supabaseUrl}/rest/v1/editorial_auth_outbox?select=id&limit=0`, {
  headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
}, 'Staging service-role project probe');
if (!serviceProbe.response.ok || !Array.isArray(serviceProbe.body)) fail('Staging service-role key was not accepted for a service-role-only table on the expected project.');
pass('staging anon and service-role API credentials validated against the pinned Supabase project');

// Prove all three test credentials and roles before any Worker build/deploy.
const sessions = new Map();
for (const person of people) {
  const login = await safeFetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: person.email, password: person.password }),
  }, `${person.role} staging login`);
  if (!login.response.ok || !login.body?.access_token || login.body.user?.email_confirmed_at == null
      || login.body.user?.email?.toLowerCase() !== person.email.trim().toLowerCase()) {
    fail(`The staging ${person.role} test identity is not confirmed or cannot authenticate.`);
  }
  const roleRows = await safeFetch(`${supabaseUrl}/rest/v1/editorial_roles?select=role,status&user_id=eq.${encodeURIComponent(login.body.user.id)}`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${login.body.access_token}` },
  }, `${person.role} role verification`);
  if (!roleRows.response.ok || !Array.isArray(roleRows.body)
      || roleRows.body.length !== 1 || roleRows.body[0].role !== person.role || roleRows.body[0].status !== 'active') {
    fail(`The staging ${person.role} test identity does not have exactly one active matching role.`);
  }
  sessions.set(person.role, login.body.access_token);
}
pass('three distinct staging test identities authenticate and carry exactly their active expected roles');

// Exercise Storage policy behavior before deploy using unique temporary objects.
// Every path is random, and cleanup uses only the pinned staging service-role key.
const runId = randomUUID().replaceAll('-', '');
const chiefPath = `editorial/preflight-${runId}-chief.png`;
const journalistPath = `editorial/preflight-${runId}-journalist.png`;
const wrongMimePath = `editorial/preflight-${runId}-wrong-mime.txt`;
const tooLargePath = `editorial/preflight-${runId}-too-large.png`;
const createdPaths = new Set();
const storageRequest = (route, { token, method = 'GET', body, headers = {}, timeout = 30_000 } = {}) => safeFetch(
  `${supabaseUrl}/storage/v1/${route}`,
  { method, headers: { apikey: anonKey, Authorization: `Bearer ${token ?? anonKey}`, ...headers }, body, signal: AbortSignal.timeout(timeout) },
  'Staging Storage policy check',
);
async function upload(path, token, bytes, mime, timeout = 30_000) {
  const result = await storageRequest(`object/newsroom-media/${path}`, {
    token, method: 'POST', body: bytes, timeout,
    headers: { 'Content-Type': mime, 'x-upsert': 'false' },
  });
  if (result.response.ok) createdPaths.add(path);
  return result;
}
async function cleanupStorage() {
  let cleanupOk = true;
  for (const path of createdPaths) {
    const result = await storageRequest(`object/newsroom-media/${path}`, { token: serviceRoleKey, method: 'DELETE' });
    if (!result.response.ok) cleanupOk = false;
  }
  return cleanupOk;
}
let storageFailure = null;
try {
  const chiefToken = sessions.get('chief_editor');
  const assistantToken = sessions.get('assistant_chief_editor');
  const journalistToken = sessions.get('journalist');
  const chiefList = await storageRequest('object/list/newsroom-media', {
    token: chiefToken, method: 'POST', body: JSON.stringify({ prefix: 'editorial', limit: 1, offset: 0 }),
    headers: { 'Content-Type': 'application/json' },
  });
  if (!chiefList.response.ok) fail('Chief Editor cannot list the staging media bucket.');
  const assistantList = await storageRequest('object/list/newsroom-media', {
    token: assistantToken, method: 'POST', body: JSON.stringify({ prefix: 'editorial', limit: 1, offset: 0 }),
    headers: { 'Content-Type': 'application/json' },
  });
  if (!assistantList.response.ok) fail('Assistant Chief Editor cannot list the staging media bucket.');
  const anonList = await storageRequest('object/list/newsroom-media', {
    method: 'POST', body: JSON.stringify({ prefix: 'editorial', limit: 1, offset: 0 }),
    headers: { 'Content-Type': 'application/json' },
  });
  if (anonList.response.ok) fail('Anonymous Storage object listing is unexpectedly allowed.');
  const journalistList = await storageRequest('object/list/newsroom-media', {
    token: journalistToken, method: 'POST', body: JSON.stringify({ prefix: 'editorial', limit: 1, offset: 0 }),
    headers: { 'Content-Type': 'application/json' },
  });
  if (journalistList.response.ok) fail('Journalist Storage object listing is unexpectedly allowed.');

  const chiefUpload = await upload(chiefPath, chiefToken, PNG, 'image/png');
  if (!chiefUpload.response.ok) fail('Chief Editor cannot upload the allowed staging PNG.');
  const publicRead = await storageRequest(`object/public/newsroom-media/${chiefPath}`, { method: 'GET' });
  if (!publicRead.response.ok) fail('Public read of the approved staging media object failed.');
  const assistantUpsert = await storageRequest(`object/newsroom-media/${chiefPath}`, {
    token: assistantToken, method: 'POST', body: PNG,
    headers: { 'Content-Type': 'image/png', 'x-upsert': 'true' },
  });
  if (!assistantUpsert.response.ok) fail('Assistant Chief Editor cannot update an editor-owned staging media object.');
  const journalistUpload = await upload(journalistPath, journalistToken, PNG, 'image/png');
  if (journalistUpload.response.ok) fail('Journalist unexpectedly uploaded to editor-only Storage.');
  const wrongMime = await upload(wrongMimePath, chiefToken, PNG, 'text/plain');
  if (wrongMime.response.ok) fail('Staging Storage accepted a disallowed MIME type.');
  const tooLarge = await upload(tooLargePath, chiefToken, Buffer.alloc(10 * 1024 * 1024 + 1), 'image/png', 90_000);
  if (tooLarge.response.ok) fail('Staging Storage accepted an object larger than the 10 MiB bucket limit.');
  const assistantDelete = await storageRequest(`object/newsroom-media/${chiefPath}`, { token: assistantToken, method: 'DELETE' });
  if (!assistantDelete.response.ok) fail('Assistant Chief Editor cannot delete the editor-owned staging media object.');
  createdPaths.delete(chiefPath);
  pass('Storage policies: Chief/Assistant list and mutate; Journalist/anon denied; public read works; MIME and size limits reject; temp objects cleaned');
} catch (error) {
  storageFailure = error;
} finally {
  const cleanupOk = await cleanupStorage();
  if (!cleanupOk) fail('Staging Storage preflight cleanup failed; do not deploy or rerun until the random preflight objects are removed.');
}
if (storageFailure) throw storageFailure;

const gmailTestId = `bbk-staging-${randomUUID()}`;
let gmailSmokeReceipt;
try {
  const sender = createEmailSender(gmailConfiguration);
  gmailSmokeReceipt = await sender.sendSmokeTest({
    idempotencyKey: `bbk-staging-gmail-smoke-${gmailTestId}`,
    testId: gmailTestId,
  });
} catch (error) {
  const code = error instanceof EmailDeliveryError ? error.code : 'gmail_smoke_failed';
  fail(`Gmail Apps Script real-delivery smoke test failed (${code}); no Worker deployment was performed.`);
}
const gmailSmokeTest = {
  ok: true,
  account: OFFICIAL_GMAIL_ACCOUNT,
  recipient: OFFICIAL_GMAIL_ACCOUNT,
  messageId: gmailSmokeReceipt.providerMessageId,
  testId: gmailTestId,
};
const acceptanceGate = assertStagingExecutionGate({ ...gateConfig, authConfig, gmailSmokeTest });
pass(`Gmail Apps Script sent a real staging test to ${OFFICIAL_GMAIL_ACCOUNT}; test_id=${gmailTestId}; receipt=${gmailSmokeReceipt.providerMessageId}`);
pass(`predeploy configuration gate passed (${acceptanceGate.projectRef}, ${acceptanceGate.workerName}, Gmail account and exact staging callbacks); no Worker deployment performed by this script`);
