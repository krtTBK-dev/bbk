import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const url = process.env.BBK_LOCAL_SUPABASE_URL;
const serviceRoleKey = process.env.BBK_LOCAL_SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRoleKey) throw new Error('Local Supabase URL and service-role key are required.');

const endpoint = new URL(url);
if (endpoint.protocol !== 'http:'
  || !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
  || endpoint.port !== '54321') {
  throw new Error('Refusing restore bucket setup: target must be loopback Supabase Local on port 54321.');
}

const client = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});
const bucket = 'newsroom-media';
const expectedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const { data: existing, error: lookupError } = await client.storage.getBucket(bucket);
if (lookupError && !/not found|does not exist/i.test(lookupError.message)) {
  throw new Error('Could not inspect the isolated local newsroom-media bucket.');
}
if (!existing) {
  const { error } = await client.storage.createBucket(bucket, {
    public: true,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: expectedMimeTypes,
  });
  if (error) throw new Error('Could not create the isolated local newsroom-media bucket.');
}
const { data: verified, error: verifyError } = await client.storage.getBucket(bucket);
assert.ifError(verifyError);
assert.equal(verified.public, true);
assert.equal(Number(verified.file_size_limit), 10 * 1024 * 1024);
assert.deepEqual(verified.allowed_mime_types, expectedMimeTypes);

const { data: objects, error: listError } = await client.storage.from(bucket).list('', { limit: 1 });
assert.ifError(listError);
assert.equal(objects.length, 0, 'restore target bucket must be empty before restore');

console.log('PASS: isolated local newsroom-media bucket is correctly configured and empty.');
