import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const target = process.env.BBK_STORAGE_TARGET;
const urlText = process.env.BBK_STORAGE_SUPABASE_URL;
const anonKey = process.env.BBK_STORAGE_SUPABASE_ANON_KEY;
const email = process.env.BBK_STORAGE_BACKUP_EMAIL;
const password = process.env.BBK_STORAGE_BACKUP_PASSWORD;
const outputDir = process.env.BBK_STORAGE_OUTPUT_DIR;
const bucket = process.env.BBK_STORAGE_BUCKET || 'newsroom-media';
const expectedProjectRef = process.env.BBK_STORAGE_PROJECT_REF || '';
const maxTotalBytes = Number(process.env.BBK_STORAGE_MAX_TOTAL_BYTES || 5368709120);

function requireTarget() {
  if (bucket !== 'newsroom-media') throw new Error('Refusing unexpected Storage bucket.');
  const url = new URL(urlText || '');
  if (target === 'local') {
    if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.port !== '54321') {
      throw new Error('Local Storage backup accepts only loopback Supabase on port 54321.');
    }
    return url;
  }
  if (target === 'production') {
    if (expectedProjectRef !== 'mplzoqudbzrevhehghbc'
      || url.protocol !== 'https:'
      || url.hostname !== 'mplzoqudbzrevhehghbc.supabase.co'
      || url.pathname !== '/') {
      throw new Error('Production Storage backup target does not match the fixed BBK project.');
    }
    return url;
  }
  throw new Error('BBK_STORAGE_TARGET must be explicitly set to local or production.');
}

function safePath(value) {
  if (typeof value !== 'string' || !value || value.startsWith('/') || value.includes('\\') || value.length > 1024) return false;
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;
  return value.split('/').every((part) => part && part !== '.' && part !== '..');
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

const url = requireTarget();
if (!anonKey || !email || !password || !outputDir) {
  throw new Error('Storage backup requires anon key, dedicated backup identity credentials, and output directory.');
}

const root = path.resolve(outputDir);
await mkdir(root, { recursive: true, mode: 0o700 });
const existing = await readdir(root);
if (existing.length) throw new Error('Storage backup output directory must be empty.');
const objectsDir = path.join(root, 'objects');
await mkdir(objectsDir, { recursive: true, mode: 0o700 });

const client = createClient(url.toString(), anonKey, {
  auth: { autoRefreshToken: true, persistSession: false, detectSessionInUrl: false },
});

const { data: signInData, error: signInError } = await client.auth.signInWithPassword({ email, password });
if (signInError || !signInData.session?.access_token) throw new Error('Storage backup identity authentication failed.');
const { data: userData, error: userError } = await client.auth.getUser();
if (userError || userData.user?.app_metadata?.bbk_storage_backup !== true) {
  throw new Error('Authenticated identity does not carry the server-controlled BBK Storage backup claim.');
}

async function listAllObjects() {
  const files = [];
  const visitedFolders = new Set();
  async function walk(prefix) {
    let offset = 0;
    for (;;) {
      const { data, error } = await client.storage.from(bucket).list(prefix, {
        limit: 100,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });
      if (error) throw new Error('Storage object listing failed; the backup identity policy or Storage API is not ready.');
      const rows = data ?? [];
      for (const item of rows) {
        const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
        if (!safePath(objectPath)) throw new Error('Storage returned an invalid object path; refusing to archive it.');
        if (item.id === null || item.id === undefined) {
          if (!visitedFolders.has(objectPath)) {
            visitedFolders.add(objectPath);
            await walk(objectPath);
          }
        } else {
          files.push({
            path: objectPath,
            id: item.id,
            created_at: item.created_at ?? null,
            updated_at: item.updated_at ?? null,
            last_accessed_at: item.last_accessed_at ?? null,
            metadata: item.metadata ?? {},
            owner: item.owner ?? null,
            owner_id: item.owner_id ?? null,
          });
        }
      }
      if (rows.length < 100) break;
      offset += rows.length;
    }
  }
  await walk('');
  files.sort((a, b) => a.path.localeCompare(b.path));
  const seen = new Set();
  for (const file of files) {
    if (seen.has(file.path)) throw new Error('Storage listing returned a duplicate object path.');
    seen.add(file.path);
  }
  return files;
}

const before = await listAllObjects();
const configuredExpected = process.env.BBK_STORAGE_EXPECTED_OBJECT_COUNT;
if (configuredExpected !== undefined && configuredExpected !== '') {
  const expected = Number(configuredExpected);
  if (!Number.isSafeInteger(expected) || expected < 0 || expected !== before.length) {
    throw new Error('Storage list count does not match the protected database inventory count.');
  }
}

if (!Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < 1 || maxTotalBytes > 5368709120) {
  throw new Error('Storage backup maximum byte limit must be an integer between 1 and 5 GiB.');
}

let downloadedBytes = 0;
const manifestEntries = [];
for (let i = 0; i < before.length; i++) {
  const item = before[i];
  const { data: publicData } = client.storage.from(bucket).getPublicUrl(item.path);
  if (!publicData?.publicUrl) throw new Error('Could not resolve public media URL for a listed object.');
  const response = await fetch(publicData.publicUrl, {
    headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Could not download a listed public media object (HTTP ${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const declaredSize = Number(item.metadata?.size);
  if (Number.isFinite(declaredSize) && declaredSize >= 0 && declaredSize !== bytes.length) {
    throw new Error('Downloaded object byte count differs from Storage metadata.');
  }
  if (bytes.length > 10 * 1024 * 1024) throw new Error('Storage object exceeds the reviewed newsroom-media 10 MiB limit.');
  downloadedBytes += bytes.length;
  if (downloadedBytes > maxTotalBytes) throw new Error('Storage backup exceeds the 5 GiB per-run safety limit.');
  const fileName = `object-${String(i + 1).padStart(8, '0')}.bin`;
  await writeFile(path.join(objectsDir, fileName), bytes, { mode: 0o600, flag: 'wx' });
  manifestEntries.push({
    ...item,
    archive_file: `objects/${fileName}`,
    byte_count: bytes.length,
    sha256: sha256(bytes),
  });
}

const after = await listAllObjects();
const fingerprint = (items) => items.map((item) => ({
  path: item.path,
  id: item.id,
  created_at: item.created_at,
  updated_at: item.updated_at,
  metadata: item.metadata,
}));
if (stable(fingerprint(before)) !== stable(fingerprint(after))) {
  throw new Error('Storage object inventory changed during backup; freeze writes and rerun.');
}
if (manifestEntries.length !== after.length) throw new Error('Storage object count changed during download.');

const manifest = {
  format: 'bbk-storage-backup-v1',
  generated_at: new Date().toISOString(),
  project_ref: expectedProjectRef || 'local-test',
  bucket: {
    id: 'newsroom-media',
    public: true,
    file_size_limit: 10485760,
    allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  },
  object_count: manifestEntries.length,
  total_bytes: downloadedBytes,
  objects: manifestEntries,
  limitations: [
    'Current live object bytes and Storage list metadata are captured; historical object versions are not included.',
    'Storage system identifiers and timestamps are recorded for audit but are regenerated on restore.',
    'The public newsroom-media bucket already permits downloads by known URL; the dedicated backup JWT is restricted to object listing only.',
  ],
};
await writeFile(path.join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
const fileList = ['manifest.json', ...manifestEntries.map((entry) => entry.archive_file)];
const sums = [];
for (const relative of fileList) {
  const bytes = await readFile(path.join(root, relative));
  sums.push(`${sha256(bytes)}  ${relative}`);
}
await writeFile(path.join(root, 'SHA256SUMS'), sums.join('\n') + '\n', { mode: 0o600, flag: 'wx' });

await client.auth.signOut();
console.log(`PASS: read-only Storage backup captured ${manifestEntries.length} newsroom-media object(s); inventory remained stable; SHA-256 manifest written.`);
