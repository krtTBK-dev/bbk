import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const PROJECT_REF = 'xoilwpfffnhzemvftwxs';
const APPROVAL = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';
const SUPABASE_URL = `https://${PROJECT_REF}.supabase.co`;
const BUCKET = 'newsroom-media';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lHcAAAAASUVORK5CYII=', 'base64');

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required staging media test configuration: ${name}`);
  return value;
}
function fail(message) { throw new Error(message); }

const configuredUrl = required('BBK_STAGING_SUPABASE_URL');
const anonKey = required('BBK_STAGING_SUPABASE_ANON_KEY');
const approval = required('BBK_STAGING_MUTATION_APPROVAL');
const people = [
  { role: 'chief_editor', email: required('BBK_STAGING_CHIEF_TEST_EMAIL'), password: required('BBK_STAGING_CHIEF_TEST_PASSWORD') },
  { role: 'assistant_chief_editor', email: required('BBK_STAGING_ASSISTANT_TEST_EMAIL'), password: required('BBK_STAGING_ASSISTANT_TEST_PASSWORD') },
  { role: 'journalist', email: required('BBK_STAGING_JOURNALIST_TEST_EMAIL'), password: required('BBK_STAGING_JOURNALIST_TEST_PASSWORD') },
];
if (approval !== APPROVAL) fail('The exact non-production media-test approval is missing.');
if (configuredUrl !== SUPABASE_URL) fail('Refusing a Supabase URL other than the pinned staging project.');
const emails = people.map(({ email }) => email.trim().toLowerCase());
if (new Set(emails).size !== people.length || emails.includes('krtbukitkepayang@gmail.com')) {
  fail('The three test accounts must be distinct and must not use the reserved production identity.');
}

const chiefPath = `editorial/media-acceptance-chief-${randomUUID()}.png`;
const assistantPath = `editorial/media-acceptance-assistant-${randomUUID()}.png`;
const journalistPath = `editorial/media-acceptance-denied-${randomUUID()}.png`;
const sessions = new Map();
const createdPaths = new Set();
let unexpectedJournalistUpload = false;
let testFailure;

async function api(path, { token, method = 'GET', body, contentType, extraHeaders = {} } = {}) {
  const headers = { apikey: anonKey, Authorization: `Bearer ${token ?? anonKey}`, ...extraHeaders };
  if (contentType) headers['Content-Type'] = contentType;
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}${path}`, {
      method, headers, body, cache: 'no-store', signal: AbortSignal.timeout(20_000),
    });
  } catch {
    fail('A pinned staging Supabase API request failed; response details withheld.');
  }
  return response;
}
async function responseJson(response) { return response.json().catch(() => null); }
async function signIn(person) {
  const response = await api('/auth/v1/token?grant_type=password', {
    method: 'POST', contentType: 'application/json',
    body: JSON.stringify({ email: person.email, password: person.password }),
  });
  const session = await responseJson(response);
  if (!response.ok || !session?.access_token || !session.user?.id
      || session.user?.email_confirmed_at == null
      || session.user?.email?.toLowerCase() !== person.email.trim().toLowerCase()) {
    fail(`The staging ${person.role} account could not authenticate as the expected confirmed identity.`);
  }
  const roleResponse = await api(`/rest/v1/editorial_roles?select=role,status&user_id=eq.${encodeURIComponent(session.user.id)}`, {
    token: session.access_token,
  });
  const roles = await responseJson(roleResponse);
  if (!roleResponse.ok || !Array.isArray(roles) || roles.length !== 1
      || roles[0].role !== person.role || roles[0].status !== 'active') {
    fail(`The staging ${person.role} account does not have exactly one active matching role.`);
  }
  sessions.set(person.role, session.access_token);
  return session.access_token;
}
function objectEndpoint(path, mode = '') {
  return `/storage/v1/object/${mode ? `${mode}/` : ''}${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
}
async function upload(token, path) {
  const response = await api(objectEndpoint(path), {
    token, method: 'POST', contentType: 'image/png', body: PNG,
    extraHeaders: { 'x-upsert': 'false' },
  });
  if (!response.ok) fail('An authorized editor could not upload its unique staging test object.');
  createdPaths.add(path);
}
async function downloadMatches(token, path, expectedBytes, description) {
  const response = await api(objectEndpoint(path, 'authenticated'), { token });
  if (!response.ok) fail(`${description} could not read the staging test object.`);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), expectedBytes, `${description} returned unexpected persisted bytes`);
}
async function update(token, path, bytes, description) {
  const response = await api(objectEndpoint(path), {
    token, method: 'PUT', contentType: 'image/png', body: bytes,
    extraHeaders: { 'x-upsert': 'true' },
  });
  if (!response.ok) fail(`${description} could not update the staging test object.`);
}
async function deleteObjects(token, paths) {
  const response = await api(`/storage/v1/object/${BUCKET}`, {
    token, method: 'DELETE', contentType: 'application/json', body: JSON.stringify({ prefixes: paths }),
  });
  return { response, body: await responseJson(response) };
}
function deletionConfirmed(body, path) {
  const filename = path.split('/').at(-1);
  return Array.isArray(body) && body.some((entry) => entry.name === path || entry.name === filename);
}
async function assertDeleted(path, token) {
  const response = await api(objectEndpoint(path, 'authenticated'), { token });
  if (response.ok) fail('A staging test object remained readable after deletion.');
}

try {
  const chief = await signIn(people[0]);
  const assistant = await signIn(people[1]);
  const journalist = await signIn(people[2]);

  for (const [role, token] of [['Chief Editor', chief], ['Assistant Chief Editor', assistant]]) {
    const list = await api(`/storage/v1/object/list/${BUCKET}`, {
      token, method: 'POST', contentType: 'application/json',
      body: JSON.stringify({ prefix: 'editorial', limit: 1, offset: 0 }),
    });
    if (!list.ok) fail(`${role} could not list/read the staging media bucket.`);
  }

  await upload(chief, chiefPath);
  await upload(assistant, assistantPath);
  console.log('PASS: Chief Editor and Assistant Chief Editor uploaded separate unique image/png objects.');

  await downloadMatches(chief, chiefPath, PNG, 'Chief Editor');
  await downloadMatches(assistant, chiefPath, PNG, 'Assistant Chief Editor reading Chief-owned object');
  await downloadMatches(assistant, assistantPath, PNG, 'Assistant Chief Editor');
  await downloadMatches(chief, assistantPath, PNG, 'Chief Editor reading Assistant-owned object');
  const publicResponse = await api(objectEndpoint(chiefPath, 'public'));
  if (!publicResponse.ok || !Buffer.from(await publicResponse.arrayBuffer()).equals(PNG)) {
    fail('Public direct read did not return the staging test image bytes.');
  }
  console.log('PASS: both editors can read each other’s media; public direct read returns the image bytes.');

  const chiefReplacement = Buffer.concat([PNG, Buffer.from('chief editor staging media update')]);
  const assistantReplacement = Buffer.concat([PNG, Buffer.from('assistant editor staging media update')]);
  await update(chief, chiefPath, chiefReplacement, 'Chief Editor');
  await downloadMatches(chief, chiefPath, chiefReplacement, 'Chief Editor after update');
  await update(assistant, assistantPath, assistantReplacement, 'Assistant Chief Editor');
  await downloadMatches(assistant, assistantPath, assistantReplacement, 'Assistant Chief Editor after update');
  await update(assistant, chiefPath, PNG, 'Assistant Chief Editor cross-editor update');
  await downloadMatches(chief, chiefPath, PNG, 'Chief Editor after cross-editor update');
  await update(chief, assistantPath, PNG, 'Chief Editor cross-editor update');
  await downloadMatches(assistant, assistantPath, PNG, 'Assistant Chief Editor after cross-editor update');
  console.log('PASS: both editors updated own and cross-editor objects; persisted bytes verified.');

  const journalistUpload = await api(objectEndpoint(journalistPath), {
    token: journalist, method: 'POST', contentType: 'image/png', body: PNG,
    extraHeaders: { 'x-upsert': 'false' },
  });
  if (journalistUpload.ok) {
    unexpectedJournalistUpload = true;
    createdPaths.add(journalistPath);
    fail('Journalist unexpectedly uploaded to the editor-managed media bucket.');
  }
  const journalistUpdate = await api(objectEndpoint(chiefPath), {
    token: journalist, method: 'PUT', contentType: 'image/png', body: PNG,
    extraHeaders: { 'x-upsert': 'true' },
  });
  if (journalistUpdate.ok) fail('Journalist unexpectedly updated an editor-owned media object.');
  const journalistDelete = await deleteObjects(journalist, [chiefPath]);
  if (journalistDelete.response.ok && deletionConfirmed(journalistDelete.body, chiefPath)) {
    fail('Journalist unexpectedly deleted an editor-owned media object.');
  }
  console.log('PASS: journalist upload, update and delete are denied.');

  const assistantDelete = await deleteObjects(assistant, [chiefPath]);
  if (!assistantDelete.response.ok || !deletionConfirmed(assistantDelete.body, chiefPath)) {
    fail('Assistant Chief Editor could not delete the Chief Editor test object.');
  }
  createdPaths.delete(chiefPath);
  await assertDeleted(chiefPath, chief);

  const chiefDelete = await deleteObjects(chief, [assistantPath]);
  if (!chiefDelete.response.ok || !deletionConfirmed(chiefDelete.body, assistantPath)) {
    fail('Chief Editor could not delete the Assistant Chief Editor test object.');
  }
  createdPaths.delete(assistantPath);
  await assertDeleted(assistantPath, assistant);
  console.log('PASS: each editor deleted the other editor’s object; both were unreadable after deletion.');
} catch (error) {
  testFailure = error;
} finally {
  if (createdPaths.size > 0) {
    const chief = sessions.get('chief_editor');
    if (!chief) {
      console.error('CLEANUP FAILURE: staging test objects exist but no Chief Editor session is available to remove them.');
      testFailure ??= new Error('Staging media cleanup could not authenticate the Chief Editor.');
    } else {
      try {
        const paths = [...createdPaths];
        const cleanup = await deleteObjects(chief, paths);
        if (!cleanup.response.ok || paths.some((path) => !deletionConfirmed(cleanup.body, path))) {
          console.error('CLEANUP FAILURE: staging test object removal was not confirmed; manually remove only this run’s random media-acceptance object paths.');
          testFailure ??= new Error('Staging media cleanup was not confirmed.');
        } else {
          createdPaths.clear();
          unexpectedJournalistUpload = false;
          console.log('PASS: unique staging test object cleanup confirmed.');
        }
      } catch {
        console.error('CLEANUP FAILURE: staging test object removal could not be confirmed; manually remove only this run’s random media-acceptance object paths.');
        testFailure ??= new Error('Staging media cleanup was not confirmed.');
      }
    }
  }
}

if (testFailure) {
  console.error(`FAIL: ${testFailure instanceof Error ? testFailure.message : 'staging media acceptance failed; details withheld'}`);
  process.exitCode = 1;
} else {
  console.log('PASS: staging media CRUD acceptance completed using the three real staging role accounts; no production target was accessed.');
}
