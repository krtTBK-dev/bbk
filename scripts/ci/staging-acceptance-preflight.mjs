import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { assertStagingExecutionGate, STAGING_PROJECT_REF, STAGING_WORKER_NAME } from '../../lib/editorial/staging-execution-gate.mjs';
import { evaluateRestrictedStorageListing, findVerifiedStorageReference, storageListingContainsReference } from '../../lib/editorial/staging-storage-list-assertion.mjs';
import { cleanupStoragePrefix } from '../../lib/editorial/staging-storage-cleanup.mjs';
import { revokeStagingTestAccountSessions } from '../staging-auth-session-safety.mjs';

const APPROVAL = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';
const PRODUCTION_IDENTITY = 'krtbukitkepayang@gmail.com';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lHcAAAAASUVORK5CYII=', 'base64');
let phase = 'configuration';
let safeFailure = '';
function setPhase(value) { phase = value; }
function addSummary(line) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path) { try { appendFileSync(path, `${line}\n`); } catch { /* Diagnostics must not mask preflight. */ } }
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) fail(`Missing required staging configuration: ${name}`);
  return value;
}
function pass(message) { console.log(`PASS: ${message}`); addSummary(`- PASS: ${message}`); }
function fail(message) { safeFailure = message; throw new Error(message); }
function parseJsonOrNull(text) { try { return text ? JSON.parse(text) : null; } catch { return null; } }
function safeCloudflareErrorSummary(result, sensitiveValues = []) {
  const errors = Array.isArray(result.body?.errors) ? result.body.errors.slice(0, 4) : [];
  const codes = [...new Set(errors
    .map((error) => error?.code)
    .filter((code) => Number.isInteger(code) || (typeof code === 'string' && /^\d{1,10}$/.test(code)))
    .map(String))];
  const messages = errors.map((error) => {
    if (typeof error?.message !== 'string') return '';
    let message = error.message;
    for (const secret of sensitiveValues) {
      if (secret) message = message.split(secret).join('[REDACTED]');
    }
    return message
      .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
      .replace(/https?:\/\/\S+/gi, '[URL]')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED]')
      .replace(/\b[0-9a-f]{32,}\b/gi, '[REDACTED]')
      .replace(/\b[A-Za-z0-9_+/=-]{24,}\b/g, '[REDACTED]')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, 180);
  }).filter(Boolean);
  const message = messages.length ? messages.join(' | ').slice(0, 400) : 'not provided';
  return `HTTP ${result.response.status}; Cloudflare error code(s): ${codes.length ? codes.join(', ') : 'not provided'}; message: ${message}`;
}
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

async function runPreflight() {
let sessionRevocationAccounts = [];
let sessionRevocationAnonKey = '';
try {
setPhase('configuration and staging target guards');
const appUrl = required('BBK_STAGING_APP_URL');
const stagingAppHost = required('BBK_STAGING_APP_HOST');
const productionAppHosts = required('BBK_PRODUCTION_APP_HOSTS').split(',');
const supabaseUrl = required('BBK_STAGING_SUPABASE_URL');
const anonKey = required('BBK_STAGING_SUPABASE_ANON_KEY');
sessionRevocationAnonKey = anonKey;
const serviceRoleKey = required('BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY');
const managementToken = required('BBK_STAGING_SUPABASE_ACCESS_TOKEN');
const mutationApproval = required('BBK_STAGING_MUTATION_APPROVAL');
const cloudflareToken = required('BBK_STAGING_CLOUDFLARE_API_TOKEN');
const cloudflareAccountId = required('BBK_STAGING_CLOUDFLARE_ACCOUNT_ID');
const outboxSecret = required('BBK_STAGING_EDITORIAL_OUTBOX_SECRET');
const bootstrapSecret = required('BBK_STAGING_INITIAL_CHIEF_BOOTSTRAP_SECRET');
const operatorSecret = required('BBK_STAGING_EDITORIAL_OPERATOR_SECRET');
const people = [
  { role: 'chief_editor', email: required('BBK_STAGING_CHIEF_TEST_EMAIL'), password: required('BBK_STAGING_CHIEF_TEST_PASSWORD') },
  { role: 'assistant_chief_editor', email: required('BBK_STAGING_ASSISTANT_TEST_EMAIL'), password: required('BBK_STAGING_ASSISTANT_TEST_PASSWORD') },
  { role: 'journalist', email: required('BBK_STAGING_JOURNALIST_TEST_EMAIL'), password: required('BBK_STAGING_JOURNALIST_TEST_PASSWORD') },
];
sessionRevocationAccounts = people;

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
assertKeyClaims(anonKey, 'anon', 'Staging publishable/anon key');
assertKeyClaims(serviceRoleKey, 'service_role', 'Staging service-role key');

const gateConfig = {
  mode: 'predeploy', appUrl, stagingAppHost,
  supabaseUrl, projectRef: STAGING_PROJECT_REF,
  productionAppHosts,
  workerEnvironment: 'staging', expectedWorkerName: STAGING_WORKER_NAME, actualWorkerName: STAGING_WORKER_NAME,
  authRedirectUri: `${new URL(appUrl).origin}/auth/callback`,
};

// Confirm the scoped Cloudflare account/token and existing staging Worker without writes.
setPhase('Cloudflare token, account and Worker verification');
const cfVerify = await safeFetch('https://api.cloudflare.com/client/v4/user/tokens/verify', {
  headers: { Authorization: `Bearer ${cloudflareToken}` },
}, 'Cloudflare token verification');
if (!cfVerify.response.ok || cfVerify.body?.success !== true || cfVerify.body?.result?.status !== 'active') {
  fail(`Cloudflare staging API token is invalid or inactive (${safeCloudflareErrorSummary(cfVerify, [cloudflareToken])}).`);
}
const cfAccount = await safeFetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccountId)}`, {
  headers: { Authorization: `Bearer ${cloudflareToken}` },
}, 'Cloudflare account verification');
if (!cfAccount.response.ok || cfAccount.body?.success !== true || cfAccount.body?.result?.id !== cloudflareAccountId) {
  fail(`Cloudflare account ID does not match the authorized staging account (${safeCloudflareErrorSummary(cfAccount, [cloudflareToken, cloudflareAccountId])}).`);
}
const cfWorkers = await safeFetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccountId)}/workers/scripts`, {
  headers: { Authorization: `Bearer ${cloudflareToken}` },
}, 'Cloudflare staging Worker listing');
if (!cfWorkers.response.ok || cfWorkers.body?.success !== true || !Array.isArray(cfWorkers.body?.result)) {
  fail(`Cloudflare could not list scripts in the authorized staging account (${safeCloudflareErrorSummary(cfWorkers, [cloudflareToken, cloudflareAccountId])}).`);
}
const stagingWorkerVisible = cfWorkers.body.result.some((script) =>
  script?.id === STAGING_WORKER_NAME || script?.name === STAGING_WORKER_NAME);
if (!stagingWorkerVisible) {
  fail(`The authorized Cloudflare account does not list the dedicated staging Worker ${STAGING_WORKER_NAME} (HTTP ${cfWorkers.response.status}; listing succeeded).`);
}
pass('Cloudflare token/account and dedicated staging Worker identity; details withheld');

// Read the live Supabase Auth configuration through the project's Management API.
setPhase('Supabase Auth configuration verification');
const authConfigResult = await safeFetch(`https://api.supabase.com/v1/projects/${STAGING_PROJECT_REF}/config/auth`, {
  headers: { Authorization: `Bearer ${managementToken}`, Accept: 'application/json' },
}, 'Supabase Auth configuration preflight');
if (!authConfigResult.response.ok || !authConfigResult.body) fail(`Supabase Auth configuration preflight failed (HTTP ${authConfigResult.response.status}).`);
const authConfig = authConfigResult.body;
if (authConfig.disable_signup !== true || authConfig.external_email_enabled !== true || authConfig.mailer_autoconfirm !== false) {
  fail('Staging Auth signup/email confirmation settings do not match the closed-signup acceptance policy.');
}

// Validate both API keys against this project using non-mutating, zero-row reads.
setPhase('staging Supabase API key verification');
const anonProbe = await safeFetch(`${supabaseUrl}/rest/v1/public_editorial_categories?select=id&limit=0`, {
  headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
}, 'Staging anon-key project probe');
if (!anonProbe.response.ok || !Array.isArray(anonProbe.body)) fail('Staging anon key was not accepted by the expected project.');
const serviceRoleApiHeaders = { apikey: serviceRoleKey };
if (!serviceRoleKey.startsWith('sb_secret_')) serviceRoleApiHeaders.Authorization = `Bearer ${serviceRoleKey}`;
const serviceProbe = await safeFetch(`${supabaseUrl}/rest/v1/editorial_auth_outbox?select=id&limit=0`, {
  headers: serviceRoleApiHeaders,
}, 'Staging service-role project probe');
if (!serviceProbe.response.ok || !Array.isArray(serviceProbe.body)) fail('Staging service-role key was not accepted for a service-role-only table on the expected project.');
pass('staging anon and service-role API credentials validated against the pinned Supabase project');

// Prove all three test credentials and roles before any Worker build/deploy.
setPhase('three staging role login and RBAC verification');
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
setPhase('staging Storage policy checks and temporary-object cleanup');
// Every path is random; cleanup lists and deletes only under this run prefix with the verified Assistant Chief Editor session.
const runId = randomUUID().replaceAll('-', '');
const testPrefix = `editorial/preflight-${runId}`;
const chiefPath = `${testPrefix}/chief.png`;
const journalistPath = `${testPrefix}/journalist.png`;
const wrongMimePath = `${testPrefix}/wrong-mime.txt`;
const tooLargePath = `${testPrefix}/too-large.png`;
const storageRequest = (route, { token, method = 'GET', body, headers = {}, timeout = 30_000 } = {}) => safeFetch(
  `${supabaseUrl}/storage/v1/${route}`,
  { method, headers: { apikey: anonKey, Authorization: `Bearer ${token ?? anonKey}`, ...headers }, body, signal: AbortSignal.timeout(timeout) },
  'Staging Storage policy check',
);
async function upload(path, token, bytes, mime, timeout = 30_000) {
  return storageRequest(`object/newsroom-media/${path}`, {
    token, method: 'POST', body: bytes, timeout,
    headers: { 'Content-Type': mime, 'x-upsert': 'false' },
  });
}
async function cleanupStorage(token) {
  return cleanupStoragePrefix({
    prefix: testPrefix,
    candidates: [chiefPath, journalistPath, wrongMimePath, tooLargePath],
    token,
    list: async (prefix, assistantToken) => {
      const result = await storageRequest('object/list/newsroom-media', {
        token: assistantToken, method: 'POST', body: JSON.stringify({ prefix, limit: 100, offset: 0 }),
        headers: { 'Content-Type': 'application/json' },
      });
      return { ok: result.response.ok, status: result.response.status, body: result.body };
    },
    remove: async (path, assistantToken) => {
      const result = await storageRequest(`object/newsroom-media/${path}`, { token: assistantToken, method: 'DELETE' });
      return { ok: result.response.ok, status: result.response.status };
    },
  });
}
let storageFailure = null;
try {
  const chiefToken = sessions.get('chief_editor');
  const assistantToken = sessions.get('assistant_chief_editor');
  const journalistToken = sessions.get('journalist');
  const chiefUpload = await upload(chiefPath, chiefToken, PNG, 'image/png');
  if (!chiefUpload.response.ok) fail('Chief Editor cannot upload the allowed staging PNG.');

  const chiefList = await storageRequest('object/list/newsroom-media', {
    token: chiefToken, method: 'POST', body: JSON.stringify({ prefix: testPrefix, limit: 100, offset: 0 }),
    headers: { 'Content-Type': 'application/json' },
  });
  if (!chiefList.response.ok) fail('Chief Editor cannot list the staging media bucket.');
  const referenceObject = findVerifiedStorageReference(chiefList.body, chiefPath);
  if (!referenceObject) fail('Chief Editor listing did not return the verified temporary reference object; object names withheld.');

  const assistantList = await storageRequest('object/list/newsroom-media', {
    token: assistantToken, method: 'POST', body: JSON.stringify({ prefix: testPrefix, limit: 100, offset: 0 }),
    headers: { 'Content-Type': 'application/json' },
  });
  if (!assistantList.response.ok || !storageListingContainsReference(assistantList.body, referenceObject)) {
    fail('Assistant Chief Editor listing did not return the verified temporary reference object; object names withheld.');
  }

  const anonList = await storageRequest('object/list/newsroom-media', {
    method: 'POST', body: JSON.stringify({ prefix: testPrefix, limit: 100, offset: 0 }),
    headers: { 'Content-Type': 'application/json' },
  });
  const anonListingResult = evaluateRestrictedStorageListing({ status: anonList.response.status, body: anonList.body }, referenceObject);
  if (anonListingResult.outcome === 'fail') fail(`Anonymous Storage listing exposed protected object entries; names and metadata were withheld (${anonListingResult.reason}).`);
  if (anonListingResult.outcome === 'inconclusive') fail(`INCONCLUSIVE: anonymous Storage listing could not be verified (${anonListingResult.reason}); no object names or metadata were logged.`);
  pass('Anonymous Storage listing denied; verified temporary reference object absent from the response; names withheld');

  const journalistList = await storageRequest('object/list/newsroom-media', {
    token: journalistToken, method: 'POST', body: JSON.stringify({ prefix: testPrefix, limit: 100, offset: 0 }),
    headers: { 'Content-Type': 'application/json' },
  });
  const journalistListingResult = evaluateRestrictedStorageListing({ status: journalistList.response.status, body: journalistList.body }, referenceObject);
  if (journalistListingResult.outcome === 'fail') fail(`Journalist Storage listing exposed protected object entries; names and metadata were withheld (${journalistListingResult.reason}).`);
  if (journalistListingResult.outcome === 'inconclusive') fail(`INCONCLUSIVE: Journalist Storage listing could not be verified (${journalistListingResult.reason}); no object names or metadata were logged.`);
  pass('Journalist Storage listing denied; verified temporary reference object absent from the response; names withheld');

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
  pass('Storage checks passed: Chief/Assistant list and mutate; Journalist/anon listing denied; public read works; MIME and size limits reject; cleanup pending');
} catch (error) {
  storageFailure = error;
} finally {
  const cleanupResult = await cleanupStorage(sessions.get('assistant_chief_editor'));
  if (!cleanupResult.ok) {
    const status = Number.isInteger(cleanupResult.status) ? `HTTP ${cleanupResult.status}` : 'HTTP status unavailable';
    const problem = cleanupResult.reason === 'objects_remain'
      ? 'random test objects remain after cleanup retries'
      : 'final cleanup verification failed';
    fail(`Staging Storage cleanup ${problem} (${status}); no object names, response bodies, or credentials were logged.`);
  }
  pass('All random staging Storage test paths were deleted or confirmed absent using the verified Assistant Chief Editor session.');
}
if (storageFailure) throw storageFailure;

setPhase('final non-production deployment guard');
const acceptanceGate = assertStagingExecutionGate({ ...gateConfig, authConfig });
pass(`predeploy configuration gate passed (${acceptanceGate.projectRef}, ${acceptanceGate.workerName}, staging Auth callbacks and denylist); no mutation or Worker deployment performed by this script`);
} finally {
  if (sessionRevocationAccounts.length > 0) {
    try {
      const revokedRoles = await revokeStagingTestAccountSessions({
        supabaseUrl: `https://${STAGING_PROJECT_REF}.supabase.co`,
        projectRef: STAGING_PROJECT_REF,
        anonKey: sessionRevocationAnonKey,
        accounts: sessionRevocationAccounts,
      });
      pass(`globally revoked and refresh-token-verified staging test sessions for ${revokedRoles.join(', ')}`);
    } catch {
      fail('Staging preflight test-account global sign-out or old-refresh-token verification failed.');
    }
  }
}
}

runPreflight().catch((error) => {
  const reason = safeFailure || (error instanceof Error && error.message.startsWith('Missing required staging configuration:')
    ? error.message : 'unexpected preflight error; details withheld');
  const diagnostic = `FAIL: staging preflight phase "${phase}"; ${reason}; no migration or Worker deployment was performed.`;
  console.error(`::error title=staging preflight failed::${diagnostic}`);
  addSummary(`- ${diagnostic}`);
  process.exitCode = 1;
});
