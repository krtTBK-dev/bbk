import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const url = process.env.BBK_LOCAL_SUPABASE_URL;
const anonKey = process.env.BBK_LOCAL_SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.BBK_LOCAL_SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anonKey || !serviceRoleKey) {
  throw new Error('Local Storage policy test requires local URL, anon key and service-role key from the disposable Supabase stack.');
}

const endpoint = new URL(url);
if (endpoint.protocol !== 'http:'
  || !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
  || endpoint.port !== '54321') {
  throw new Error('Refusing Storage backup-policy test: only loopback Supabase Local on port 54321 is accepted.');
}

const options = { auth: { autoRefreshToken: true, persistSession: false, detectSessionInUrl: false } };
const admin = createClient(url, serviceRoleKey, options);
const anon = createClient(url, anonKey, options);
const backupEmail = `bbk-storage-backup-${randomUUID()}@example.test`;
const ordinaryEmail = `bbk-storage-ordinary-${randomUUID()}@example.test`;
const password = `${randomBytes(32).toString('base64url')}Aa1!`;
const ordinaryPassword = `${randomBytes(32).toString('base64url')}Bb2!`;
const objectPath = `editorial/backup-policy-${randomUUID()}.png`;
const deniedPath = `editorial/backup-write-denied-${randomUUID()}.png`;
const bucket = 'newsroom-media';
const bytes = Buffer.from('89504e470d0a1a0a42424b', 'hex');
let backupUserId = null;
let ordinaryUserId = null;
let objectCreated = false;
let restoredObjectCreated = false;
let backupDirectory = null;

async function createIdentity(email, userPassword, appMetadata) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: userPassword,
    email_confirm: true,
    app_metadata: appMetadata,
    user_metadata: {},
  });
  assert.ifError(error, 'local test identity must be created');
  assert.ok(data.user?.id);
  return data.user.id;
}

async function signIn(client, email, userPassword, label) {
  const { data, error } = await client.auth.signInWithPassword({ email, password: userPassword });
  assert.ifError(error, `${label} sign-in should work`);
  assert.ok(data.session?.access_token, `${label} should receive a JWT`);
  return data.user;
}

async function findObject(client, path) {
  const folder = path.split('/').slice(0, -1).join('/');
  const filename = path.split('/').at(-1);
  const { data, error } = await client.storage.from(bucket).list(folder, {
    limit: 100,
    search: filename,
    sortBy: { column: 'name', order: 'asc' },
  });
  return { data: data ?? [], error };
}

try {
  const { data: bucketData, error: bucketError } = await admin.storage.getBucket(bucket);
  assert.ifError(bucketError, 'the reviewed newsroom-media bucket must exist');
  assert.equal(bucketData.public, true, 'the reviewed newsroom-media bucket remains public');

  // Exercise the same target setup used by the manual workflow: remove the
  // empty local bucket and recreate it through the Storage API.
  const { error: deleteBucketError } = await admin.storage.deleteBucket(bucket);
  assert.ifError(deleteBucketError, 'local test can remove an empty temporary bucket');
  const prepareRun = spawnSync(process.execPath, [
    new URL('./ci/prepare-local-bbk-storage-restore-target.mjs', import.meta.url).pathname,
  ], {
    encoding: 'utf8',
    env: {
      ...process.env,
      BBK_LOCAL_SUPABASE_URL: url,
      BBK_LOCAL_SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
    },
  });
  assert.equal(prepareRun.status, 0, `restore target setup should create the reviewed bucket: ${prepareRun.stderr}`);

  backupUserId = await createIdentity(backupEmail, password, { bbk_storage_backup: true });
  ordinaryUserId = await createIdentity(ordinaryEmail, ordinaryPassword, {});
  const backup = createClient(url, anonKey, options);
  const ordinary = createClient(url, anonKey, options);
  const backupUser = await signIn(backup, backupEmail, password, 'backup identity');
  const ordinaryUser = await signIn(ordinary, ordinaryEmail, ordinaryPassword, 'ordinary identity');

  assert.equal(backupUser.app_metadata?.bbk_storage_backup, true,
    'backup claim must be in server-controlled app_metadata');
  assert.notEqual(ordinaryUser.app_metadata?.bbk_storage_backup, true,
    'ordinary user must not start with the backup claim');

  const { error: uploadError } = await admin.storage.from(bucket).upload(objectPath, bytes, {
    contentType: 'image/png',
    cacheControl: '120',
    upsert: false,
  });
  assert.ifError(uploadError, 'service-role test fixture should create a temporary object');
  objectCreated = true;

  const listed = await findObject(backup, objectPath);
  assert.ifError(listed.error, 'backup identity should be allowed to list object metadata');
  assert.ok(listed.data.some((item) => item.name === objectPath.split('/').at(-1)),
    'backup identity should see the target media object');

  const ordinaryBefore = await findObject(ordinary, objectPath);
  assert.ok(ordinaryBefore.error || !ordinaryBefore.data.some((item) => item.name === objectPath.split('/').at(-1)),
    'ordinary authenticated user must not enumerate the media object');

  const anonymousBefore = await findObject(anon, objectPath);
  assert.ok(anonymousBefore.error || !anonymousBefore.data.some((item) => item.name === objectPath.split('/').at(-1)),
    'anonymous user must not enumerate the media object');

  const { error: metadataSpoofError } = await ordinary.auth.updateUser({
    data: { bbk_storage_backup: true },
  });
  assert.ifError(metadataSpoofError, 'ordinary user may change only their own user_metadata');
  await ordinary.auth.signOut();
  const ordinaryAfterSpoof = await signIn(ordinary, ordinaryEmail, ordinaryPassword, 'ordinary identity after metadata spoof');
  assert.notEqual(ordinaryAfterSpoof.app_metadata?.bbk_storage_backup, true,
    'user_metadata update must not change server-controlled app_metadata');
  const ordinaryAfter = await findObject(ordinary, objectPath);
  assert.ok(ordinaryAfter.error || !ordinaryAfter.data.some((item) => item.name === objectPath.split('/').at(-1)),
    'user_metadata spoof must not grant Storage list access');

  const { error: backupWriteError } = await backup.storage.from(bucket).upload(deniedPath, bytes, {
    contentType: 'image/png',
    upsert: false,
  });
  assert.ok(backupWriteError, 'backup identity must not upload objects');

  const { data: backupDeleteData, error: backupDeleteError } = await backup.storage.from(bucket).remove([objectPath]);
  assert.ok(backupDeleteError || !backupDeleteData?.some((item) => item.name === objectPath.split('/').at(-1)),
    'backup identity must not delete objects');

  // Exercise the exact backup and restore utilities used by the manual recovery workflow.
  backupDirectory = await mkdtemp(path.join(tmpdir(), 'bbk-storage-backup-test-'));
  const archiveDir = path.join(backupDirectory, 'snapshot');
  const backupRun = spawnSync(process.execPath, [
    new URL('./ci/backup-bbk-storage-objects.mjs', import.meta.url).pathname,
  ], {
    encoding: 'utf8',
    env: {
      ...process.env,
      BBK_STORAGE_TARGET: 'local',
      BBK_STORAGE_PROJECT_REF: 'local-test',
      BBK_STORAGE_SUPABASE_URL: url,
      BBK_STORAGE_SUPABASE_ANON_KEY: anonKey,
      BBK_STORAGE_BACKUP_EMAIL: backupEmail,
      BBK_STORAGE_BACKUP_PASSWORD: password,
      BBK_STORAGE_OUTPUT_DIR: archiveDir,
      BBK_STORAGE_EXPECTED_OBJECT_COUNT: '1',
    },
  });
  assert.equal(backupRun.status, 0, `read-only Storage backup utility should succeed: ${backupRun.stderr}`);
  const manifest = JSON.parse(await readFile(path.join(archiveDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.object_count, 1, 'local Storage backup must capture exactly the one isolated fixture object');
  assert.equal(manifest.objects[0].path, objectPath);
  assert.equal(manifest.objects[0].sha256, (await import('node:crypto')).createHash('sha256').update(bytes).digest('hex'));

  const { error: sourceRemoveError } = await admin.storage.from(bucket).remove([objectPath]);
  assert.ifError(sourceRemoveError, 'local test may remove source object before the restore round-trip');
  objectCreated = false;
  const restoreRun = spawnSync(process.execPath, [
    new URL('./ci/restore-bbk-storage-objects.mjs', import.meta.url).pathname,
  ], {
    encoding: 'utf8',
    env: {
      ...process.env,
      BBK_STORAGE_RESTORE_TARGET: 'local',
      BBK_STORAGE_RESTORE_SUPABASE_URL: url,
      BBK_STORAGE_RESTORE_SERVICE_ROLE_KEY: serviceRoleKey,
      BBK_STORAGE_MANIFEST: path.join(archiveDir, 'manifest.json'),
    },
  });
  assert.equal(restoreRun.status, 0, `isolated Storage restore utility should succeed: ${restoreRun.stderr}`);
  restoredObjectCreated = true;
  const { data: restoredBlob, error: restoredDownloadError } = await admin.storage.from(bucket).download(objectPath);
  assert.ifError(restoredDownloadError, 'restored Storage object must be readable');
  assert.deepEqual(Buffer.from(await restoredBlob.arrayBuffer()), bytes, 'restored object bytes must match the original source');

  const publicUrl = admin.storage.from(bucket).getPublicUrl(objectPath).data.publicUrl;
  const publicResponse = await fetch(publicUrl, { cache: 'no-store' });
  assert.equal(publicResponse.status, 200, 'public bucket object bytes remain readable by known URL');
  assert.deepEqual(Buffer.from(await publicResponse.arrayBuffer()), bytes,
    'public bytes must match the stored temporary fixture');

  const { data: roles, error: roleError } = await admin.from('editorial_roles')
    .select('user_id,role').eq('user_id', backupUserId);
  assert.ifError(roleError);
  assert.equal(roles.length, 0, 'backup identity must not receive an editorial role');
  const { data: profiles, error: profileError } = await admin.from('editorial_profiles')
    .select('user_id').eq('user_id', backupUserId);
  assert.ifError(profileError);
  assert.equal(profiles.length, 0, 'backup identity must not receive an editorial profile');

  console.log('PASS: dedicated Storage backup identity is list-only; user_metadata spoof denied; backup/restore round-trip preserved the object SHA-256; no editorial role/profile.');
} finally {
  if (objectCreated || restoredObjectCreated) await admin.storage.from(bucket).remove([objectPath]).catch(() => undefined);
  if (backupDirectory) await rm(backupDirectory, { recursive: true, force: true }).catch(() => undefined);
  await Promise.all([
    backupUserId ? admin.auth.admin.deleteUser(backupUserId) : Promise.resolve(),
    ordinaryUserId ? admin.auth.admin.deleteUser(ordinaryUserId) : Promise.resolve(),
  ]);
  await anon.auth.signOut();
}
