import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const target = process.env.BBK_STORAGE_RESTORE_TARGET;
const urlText = process.env.BBK_STORAGE_RESTORE_SUPABASE_URL;
const serviceRoleKey = process.env.BBK_STORAGE_RESTORE_SERVICE_ROLE_KEY;
const projectRef = process.env.BBK_STORAGE_RECOVERY_PROJECT_REF || '';
const manifestPath = process.env.BBK_STORAGE_MANIFEST;
const bucket = 'newsroom-media';

function targetUrl() {
  const url = new URL(urlText || '');
  if (target === 'local') {
    if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.port !== '54321') {
      throw new Error('Local Storage restore accepts only loopback Supabase on port 54321.');
    }
  } else if (target === 'recovery') {
    if (!/^[a-z0-9]{20}$/.test(projectRef)
      || projectRef === 'mplzoqudbzrevhehghbc'
      || url.protocol !== 'https:'
      || url.hostname !== `${projectRef}.supabase.co`
      || url.pathname !== '/') {
      throw new Error('Storage restore target must be a separately provisioned, non-production recovery project.');
    }
  } else {
    throw new Error('BBK_STORAGE_RESTORE_TARGET must be local or recovery; production restore is never permitted.');
  }
  return url;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function safePath(value) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 1024
    && !value.startsWith('/')
    && !value.includes('\\')
    && !/[\u0000-\u001f\u007f]/.test(value)
    && value.split('/').every((part) => part && part !== '.' && part !== '..');
}

async function listAllObjects(client) {
  const files = [];
  const visited = new Set();
  async function walk(prefix) {
    let offset = 0;
    for (;;) {
      const { data, error } = await client.storage.from(bucket).list(prefix, {
        limit: 100,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });
      if (error) throw new Error('Could not enumerate the restore target bucket.');
      const rows = data ?? [];
      for (const item of rows) {
        const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
        if (item.id === null || item.id === undefined) {
          if (!visited.has(objectPath)) {
            visited.add(objectPath);
            await walk(objectPath);
          }
        } else {
          files.push(objectPath);
        }
      }
      if (rows.length < 100) break;
      offset += rows.length;
    }
  }
  await walk('');
  return files.sort();
}

const url = targetUrl();
if (!serviceRoleKey || !manifestPath) throw new Error('Restore requires a destination service-role key and decrypted manifest path.');
const root = path.dirname(path.resolve(manifestPath));
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
if (manifest.format !== 'bbk-storage-backup-v1'
  || manifest.bucket?.id !== bucket
  || manifest.bucket?.public !== true
  || !Array.isArray(manifest.objects)
  || manifest.object_count !== manifest.objects.length) {
  throw new Error('Storage backup manifest is not a supported BBK newsroom-media snapshot.');
}

const expectedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
if (manifest.bucket.file_size_limit !== 10485760
  || stableString(manifest.bucket.allowed_mime_types) !== stableString(expectedTypes)) {
  throw new Error('Storage backup manifest bucket settings differ from the reviewed BBK baseline.');
}

function stableString(value) {
  return JSON.stringify(value);
}

const sumsText = await readFile(path.join(root, 'SHA256SUMS'), 'utf8');
const checksums = new Map();
for (const line of sumsText.split(/\r?\n/).filter(Boolean)) {
  const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
  if (!match || checksums.has(match[2])) throw new Error('Storage backup checksum manifest is malformed.');
  checksums.set(match[2], match[1]);
}
const manifestHash = checksums.get('manifest.json');
if (!manifestHash || manifestHash !== sha256(await readFile(manifestPath))) {
  throw new Error('Storage backup manifest checksum failed.');
}

const client = createClient(url.toString(), serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});
const { data: bucketData, error: bucketError } = await client.storage.getBucket(bucket);
if (bucketError) throw new Error('Recovery target bucket newsroom-media is not provisioned.');
if (bucketData.public !== true) throw new Error('Recovery target newsroom-media bucket must be public as in the reviewed baseline.');
const existing = await listAllObjects(client);
if (existing.length) throw new Error('Recovery target bucket must be empty; this script never overwrites or merges existing objects.');

const seenPaths = new Set();
let totalBytes = 0;
for (const item of manifest.objects) {
  if (!safePath(item.path) || seenPaths.has(item.path)) throw new Error('Storage manifest contains an unsafe or duplicate object path.');
  seenPaths.add(item.path);
  if (!/^objects\/object-[0-9]{8}\.bin$/.test(item.archive_file || '')) throw new Error('Storage manifest contains an unsafe archive filename.');
  const relative = item.archive_file;
  const expectedHash = checksums.get(relative);
  if (!expectedHash || expectedHash !== item.sha256) throw new Error('Storage object is missing its expected SHA-256 entry.');
  const bytes = await readFile(path.join(root, relative));
  if (sha256(bytes) !== expectedHash || bytes.length !== item.byte_count) throw new Error('Storage object bytes failed SHA-256 or size verification.');
  totalBytes += bytes.length;
  if (bytes.length > 10 * 1024 * 1024) throw new Error('Storage object exceeds the reviewed bucket file-size limit.');

  const originalMetadata = item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
  const contentType = typeof originalMetadata.mimetype === 'string'
    ? originalMetadata.mimetype : 'application/octet-stream';
  const cacheControl = /^\d+$/.test(String(originalMetadata.cacheControl ?? ''))
    ? String(originalMetadata.cacheControl) : '3600';
  const reserved = new Set(['mimetype','size','eTag','etag','cacheControl','lastModified']);
  const customMetadata = Object.fromEntries(
    Object.entries(originalMetadata).filter(([key, value]) =>
      !reserved.has(key) && ['string','number','boolean'].includes(typeof value))
  );

  const { error } = await client.storage.from(bucket).upload(item.path, bytes, {
    contentType,
    cacheControl,
    metadata: customMetadata,
    upsert: false,
  });
  if (error) throw new Error('Storage object upload failed on the isolated recovery target.');
}

const restored = await listAllObjects(client);
assert.deepEqual(restored, [...seenPaths].sort(), 'restored Storage object paths must exactly match the backup manifest');

for (const item of manifest.objects) {
  const { data, error } = await client.storage.from(bucket).download(item.path);
  if (error || !data) throw new Error('Restored Storage object cannot be downloaded for verification.');
  const bytes = Buffer.from(await data.arrayBuffer());
  if (sha256(bytes) !== item.sha256) throw new Error('Restored Storage object checksum differs from the source backup.');
}

console.log(`PASS: restored ${manifest.object_count} newsroom-media object(s) (${totalBytes} bytes) into the isolated ${target} target; every object SHA-256 verified.`);
