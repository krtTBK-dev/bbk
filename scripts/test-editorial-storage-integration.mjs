import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const url = process.env.BBK_LOCAL_SUPABASE_URL;
const anonKey = process.env.BBK_LOCAL_SUPABASE_ANON_KEY;
const editorEmail = process.env.BBK_LOCAL_EDITOR_EMAIL;
const editorPassword = process.env.BBK_LOCAL_EDITOR_PASSWORD;
const readerEmail = process.env.BBK_LOCAL_READER_EMAIL;
const readerPassword = process.env.BBK_LOCAL_READER_PASSWORD;

if (!url || !anonKey || !editorEmail || !editorPassword || !readerEmail || !readerPassword) {
  throw new Error('Set BBK_LOCAL_SUPABASE_URL, BBK_LOCAL_SUPABASE_ANON_KEY, BBK_LOCAL_EDITOR_EMAIL/PASSWORD, and BBK_LOCAL_READER_EMAIL/PASSWORD for an isolated local Supabase project.');
}

const endpoint = new URL(url);
if (endpoint.protocol !== 'http:'
  || !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
  || endpoint.port !== '54321') {
  throw new Error('Refusing Storage integration test: only a loopback local Supabase URL on port 54321 is allowed. Production and remote projects are never accepted.');
}
if (editorEmail.toLowerCase() === readerEmail.toLowerCase()) {
  throw new Error('Editor and ordinary-reader test identities must be different.');
}

const clientOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const editor = createClient(url, anonKey, clientOptions);
const reader = createClient(url, anonKey, clientOptions);
const anonymous = createClient(url, anonKey, clientOptions);
const bucket = 'newsroom-media';
const objectPath = `editorial/integration-${randomUUID()}.png`;
let uploaded = false;

async function signIn(client, email, password, label) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error, `${label} sign-in must work against the isolated local Supabase Auth`);
  assert.ok(data.session?.access_token, `${label} should receive a user JWT`);
}

try {
  await signIn(editor, editorEmail, editorPassword, 'Chief Editor');
  await signIn(reader, readerEmail, readerPassword, 'ordinary authenticated reader');

  const { data: editorRole, error: editorRoleError } = await editor.rpc('is_bbk_chief_editor');
  assert.ifError(editorRoleError);
  assert.equal(editorRole, true, 'verified Chief Editor identity and editorial_roles row must authorize');
  const { data: readerRole, error: readerRoleError } = await reader.rpc('is_bbk_chief_editor');
  assert.ifError(readerRoleError);
  assert.equal(readerRole, false, 'ordinary authenticated user must not receive the Chief Editor role');

  const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
  const { error: uploadError } = await editor.storage.from(bucket).upload(objectPath, png, {
    contentType: 'image/png', cacheControl: '60', upsert: false,
  });
  assert.ifError(uploadError, 'Chief Editor should upload an object through the authenticated Storage API');
  uploaded = true;

  const { data: objects, error: publicListError } = await anonymous.storage.from(bucket).list('editorial', {
    search: objectPath.split('/').at(-1), limit: 10,
  });
  assert.ifError(publicListError, 'anon should be allowed to list public media in the newsroom bucket');
  assert.ok(objects.some((item) => item.name === objectPath.split('/').at(-1)), 'anon should see the uploaded public media object');

  const publicUrl = anonymous.storage.from(bucket).getPublicUrl(objectPath).data.publicUrl;
  const publicResponse = await fetch(publicUrl);
  assert.equal(publicResponse.status, 200, 'anon should read the public object bytes');
  assert.deepEqual(Buffer.from(await publicResponse.arrayBuffer()), png, 'public object bytes should match the uploaded image');

  const { error: anonymousUploadError } = await anonymous.storage.from(bucket).upload(`editorial/anon-denied-${randomUUID()}.png`, png, {
    contentType: 'image/png', upsert: false,
  });
  assert.ok(anonymousUploadError, 'anonymous user must not insert Storage objects');

  const { error: readerUploadError } = await reader.storage.from(bucket).upload(`editorial/denied-${randomUUID()}.png`, png, {
    contentType: 'image/png', upsert: false,
  });
  assert.ok(readerUploadError, 'ordinary authenticated user must not insert Storage objects');

  const updatedPng = Buffer.concat([png, Buffer.from('BBK editorial update')]);
  const { error: editorUpdateError } = await editor.storage.from(bucket).update(objectPath, updatedPng, {
    contentType: 'image/png', cacheControl: '120',
  });
  assert.ifError(editorUpdateError, 'Chief Editor should update an existing object through the authenticated Storage API');
  const { data: updatedObject, error: editorReadError } = await editor.storage.from(bucket).download(objectPath);
  assert.ifError(editorReadError, 'Chief Editor should read back the updated object');
  assert.deepEqual(Buffer.from(await updatedObject.arrayBuffer()), updatedPng, 'updated object bytes should be persisted');

  const { error: readerUpdateError } = await reader.storage.from(bucket).update(objectPath, png, {
    contentType: 'image/png',
  });
  assert.ok(readerUpdateError, 'ordinary authenticated user must not update a Chief Editor object');

  const { data: readerRemoved, error: readerDeleteError } = await reader.storage.from(bucket).remove([objectPath]);
  assert.ok(readerDeleteError || !readerRemoved?.some((item) => item.name === objectPath.split('/').at(-1)),
    'ordinary authenticated user must not delete a Chief Editor object');

  const { data: editorRemoved, error: editorDeleteError } = await editor.storage.from(bucket).remove([objectPath]);
  assert.ifError(editorDeleteError, 'Chief Editor should delete the object through the authenticated Storage API');
  assert.ok(editorRemoved.some((item) => item.name === objectPath.split('/').at(-1)), 'Chief Editor delete should remove its object');
  uploaded = false;

  console.log('PASS: local Supabase Storage integration — anon read-only; ordinary user denied writes; Chief Editor upload/update/delete; public bytes verified');
} finally {
  if (uploaded) {
    await editor.storage.from(bucket).remove([objectPath]).catch(() => undefined);
  }
  await Promise.all([editor.auth.signOut(), reader.auth.signOut()]);
}
