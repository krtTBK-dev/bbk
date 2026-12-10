#!/usr/bin/env node
/**
 * One-time, resumable backfill of the checked-in BBK public snapshot into the
 * reviewed editorial schema. Defaults to a read-only dry run. Uses only the
 * official editor's Auth session and reviewed RPCs; never a service-role key.
 *
 * Run with Node 22+ type stripping, e.g.:
 *   npm run import:public-snapshot -- --dry-run
 *   npm run import:public-snapshot -- --apply
 * Production apply additionally requires explicit backup, write-freeze and
 * CTO-approval acknowledgements in the operator environment. This script does
 * not create users, alter Auth/Storage configuration, or upload local assets.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicFallbackAnnouncements, publicFallbackArticles } from '../lib/public-fallback.ts';
import { categories } from '../lib/data.ts';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STORAGE_MANIFEST_PATH = resolve(REPO_ROOT, 'supabase/public-snapshot-storage-manifest.json');

const PRODUCTION_PROJECT_REF = 'mplzoqudbzrevhehghbc';
const OFFICIAL_EDITOR_EMAIL = 'krtbukitkepayang@gmail.com';
const SOURCE_COMMIT = '5f7425d164f5325856f5b9a3a0489dd51b2143e0';
const args = process.argv.slice(2);
const mode = args[0] ?? '--dry-run';

function fail(message) {
  console.error(`Snapshot import refused: ${message}`);
  process.exitCode = 1;
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

function equalJson(left, right) {
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}

function normalizeArticle(payload) {
  const copy = { ...payload };
  // The RPC sets updatedAt at import time; that timestamp is audit metadata,
  // not part of the historical content being compared for an idempotent run.
  delete copy.updatedAt;
  if (typeof copy.publishedAt === 'string') {
    const parsed = Date.parse(copy.publishedAt);
    if (Number.isFinite(parsed)) copy.publishedAt = new Date(parsed).toISOString();
  }
  return copy;
}

function sameArticle(existing, source) {
  if (!existing || !source) return false;
  const actual = normalizeArticle(existing);
  const expected = normalizeArticle(source);
  // The RPC may add harmless server fields, but every historical source field
  // must still match before the importer treats a record as already imported.
  return Object.entries(expected).every(([key, value]) => equalJson(actual[key], value));
}

function sameAnnouncement(left, right) {
  const keys = ['id', 'text', 'articleSlug', 'active', 'priority', 'createdAt'];
  return keys.every((key) => equalJson(left?.[key], right?.[key]));
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function assertPublishableKey(key) {
  if (key.startsWith('sb_publishable_')) return;
  if (key.startsWith('sb_secret_')) throw new Error('A secret/service key is forbidden; use only the publishable/anon key.');
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8'));
    if (payload.role === 'anon') return;
  } catch {
    // Fall through to the fixed safe error; never echo the key.
  }
  throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY must be a Supabase publishable key or a legacy anon JWT.');
}

function validateMode() {
  if (!['--dry-run', '--apply'].includes(mode) || args.length > 1) {
    throw new Error('Usage: npm run import:public-snapshot -- [--dry-run|--apply]');
  }
  if (publicFallbackArticles.length !== 14 || publicFallbackAnnouncements.length !== 2 || categories.length !== 11) {
    throw new Error('Snapshot/taxonomy counts differ from the reviewed 14/2/11 source; stop for review.');
  }
  const articleIds = new Set(publicFallbackArticles.map((article) => article.id));
  const articleSlugs = new Set(publicFallbackArticles.map((article) => article.slug));
  if (articleIds.size !== 14 || articleSlugs.size !== 14
      || publicFallbackArticles.some((article) => article.status !== 'published' || !article.publishedAt)) {
    throw new Error('Snapshot article identity or publication state is invalid.');
  }
  if (new Set(publicFallbackAnnouncements.map((item) => item.id)).size !== 2) {
    throw new Error('Snapshot announcement IDs are not unique.');
  }
}

async function validateSnapshotMedia() {
  const manifest = JSON.parse(await readFile(STORAGE_MANIFEST_PATH, 'utf8'));
  if (manifest.snapshotSource?.commit !== SOURCE_COMMIT || manifest.validation?.uniqueFiles !== 45
      || !Array.isArray(manifest.assets) || manifest.assets.length !== 45) {
    throw new Error('Verified snapshot image manifest is absent or does not match the reviewed source; no import is allowed.');
  }

  const referencedPaths = new Set();
  for (const article of publicFallbackArticles) {
    for (const imagePath of [article.heroImage, ...(article.additionalImages ?? [])].filter(Boolean)) {
      if (typeof imagePath !== 'string' || !/^\/images\/[A-Za-z0-9_./-]+$/.test(imagePath)
          || imagePath.split('/').includes('..')) {
        throw new Error(`Snapshot has a non-local or unsafe image reference in ${article.id}; no import is allowed.`);
      }
      referencedPaths.add(imagePath);
    }
  }

  const publicRoot = resolve(REPO_ROOT, 'public');
  const manifestPaths = new Set();
  for (const asset of manifest.assets) {
    if (typeof asset.sourcePath !== 'string' || manifestPaths.has(asset.sourcePath)
        || !/^\/images\/[A-Za-z0-9_./-]+$/.test(asset.sourcePath)
        || asset.sourcePath.split('/').includes('..')) {
      throw new Error('Snapshot image manifest contains a duplicate or unsafe path; no import is allowed.');
    }
    const expectedRepoPath = `public${asset.sourcePath}`;
    const filePath = resolve(REPO_ROOT, expectedRepoPath);
    if (!filePath.startsWith(`${publicRoot}${sep}`) || asset.repoPath !== expectedRepoPath) {
      throw new Error('Snapshot image manifest resolves outside the public asset directory; no import is allowed.');
    }
    const bytes = await readFile(filePath);
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest !== asset.sha256 || bytes.byteLength !== asset.byteLength || asset.mimeType !== 'image/jpeg'
        || asset.decodedFormat !== 'JPEG' || !Number.isInteger(asset.width) || !Number.isInteger(asset.height)) {
      throw new Error(`Snapshot image differs from its verified manifest: ${asset.sourcePath}; no import is allowed.`);
    }
    manifestPaths.add(asset.sourcePath);
  }

  if (referencedPaths.size !== 45 || manifestPaths.size !== referencedPaths.size
      || [...referencedPaths].some((imagePath) => !manifestPaths.has(imagePath))) {
    throw new Error('Snapshot image references and verified manifest do not match exactly; no import is allowed.');
  }
}

function makeUrl(base, path, query = {}) {
  const url = new URL(path, `${base}/`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url;
}

async function request(base, path, { anonKey, accessToken, method = 'GET', body, query } = {}) {
  const url = makeUrl(base, path, query);
  const headers = { apikey: anonKey };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error(`Request to ${url.pathname} failed; network details withheld.`);
  }
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; }
  catch { data = null; }
  if (!response.ok) throw new Error(`${method} ${url.pathname} returned HTTP ${response.status}; response body withheld.`);
  return data;
}

async function main() {
  validateMode();
  await validateSnapshotMedia();
  const supabaseUrl = required('SUPABASE_URL');
  const anonKey = required('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const expectedRef = required('BBK_EXPECTED_PROJECT_REF');
  const editorPassword = required('BBK_IMPORT_EDITOR_PASSWORD');
  const parsedUrl = new URL(supabaseUrl);
  const projectRef = parsedUrl.hostname.split('.')[0];
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(parsedUrl.hostname);
  const expectedSupabaseHost = `${expectedRef}.supabase.co`;
  if (projectRef !== expectedRef) throw new Error('SUPABASE_URL does not match BBK_EXPECTED_PROJECT_REF.');
  if (parsedUrl.hostname !== expectedSupabaseHost && !loopback) {
    throw new Error('SUPABASE_URL host must be the exact expected Supabase project host or loopback test server.');
  }
  if (parsedUrl.pathname !== '/' || parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash) {
    throw new Error('SUPABASE_URL must be a bare project origin without embedded credentials or path/query.');
  }
  if (parsedUrl.protocol !== 'https:' && !(loopback && parsedUrl.protocol === 'http:')) {
    throw new Error('HTTPS is required except for an isolated loopback test endpoint.');
  }
  assertPublishableKey(anonKey);
  if (mode === '--apply') {
    if (process.env.BBK_SNAPSHOT_IMPORT_CONFIRMATION !== 'I_APPROVE_BBK_SNAPSHOT_IMPORT'
        || process.env.BBK_EDITORIAL_WRITES_FROZEN !== 'YES') {
      throw new Error('--apply requires the explicit import confirmation and a declared editorial write freeze.');
    }
    if (projectRef === PRODUCTION_PROJECT_REF
        && (process.env.BBK_PRODUCTION_BACKUP_RESTORE_VERIFIED !== 'YES'
          || process.env.BBK_PRODUCTION_CTO_APPROVAL !== 'YES')) {
      throw new Error('Production apply requires verified backup/restore evidence and explicit CTO approval.');
    }
  }

  const email = OFFICIAL_EDITOR_EMAIL;
  const passwordLogin = await request(supabaseUrl, '/auth/v1/token?grant_type=password', {
    anonKey,
    method: 'POST',
    body: { email, password: editorPassword },
  });
  const accessToken = passwordLogin?.access_token;
  const user = passwordLogin?.user;
  if (typeof accessToken !== 'string' || user?.email?.toLowerCase() !== email
      || !user.email_confirmed_at || typeof user.id !== 'string') {
    throw new Error('The official, confirmed Chief Editor login could not be verified.');
  }

  const editorRoles = await request(supabaseUrl, '/rest/v1/editorial_roles', {
    anonKey, accessToken, query: { select: 'user_id,role', user_id: `eq.${user.id}` },
  });
  if (!Array.isArray(editorRoles) || !editorRoles.some((row) => row.role === 'chief_editor')) {
    throw new Error('The official Auth user lacks the chief_editor role; no content was written.');
  }

  const manifest = await request(supabaseUrl, '/rest/v1/editorial_install_manifest', {
    anonKey, accessToken,
    query: { select: 'id', id: 'eq.bbk_editorial_production_baseline' },
  });
  if (!Array.isArray(manifest) || manifest.length !== 1) {
    throw new Error('Reviewed editorial baseline manifest is absent; apply no content.');
  }

  const categorySlugs = [...new Set(publicFallbackArticles.map((article) => article.category))];
  const categoryRows = await request(supabaseUrl, '/rest/v1/editorial_categories', {
    anonKey, accessToken,
    query: { select: 'slug,active', slug: `in.(${categorySlugs.join(',')})` },
  });
  const activeSlugs = new Set((Array.isArray(categoryRows) ? categoryRows : [])
    .filter((row) => row.active === true).map((row) => row.slug));
  if (categorySlugs.some((slug) => !activeSlugs.has(slug))) {
    throw new Error('One or more snapshot article categories are missing or inactive; no content was written.');
  }

  const ids = publicFallbackArticles.map((article) => article.id);
  const slugs = publicFallbackArticles.map((article) => article.slug);
  const articleRows = await request(supabaseUrl, '/rest/v1/editorial_articles', {
    anonKey, accessToken,
    query: {
      select: 'id,slug,status,deleted_at,payload',
      or: `(id.in.(${ids.join(',')}),slug.in.(${slugs.join(',')}))`,
      limit: '100',
    },
  });
  if (!Array.isArray(articleRows)) throw new Error('Editorial article preflight returned an invalid response.');

  const reviewIds = publicFallbackArticles.map((article) => `snapshot-import-${article.id}`);
  const reviewRows = await request(supabaseUrl, '/rest/v1/editorial_reviews', {
    anonKey, accessToken,
    query: { select: 'id,article_id,editor_user_id,payload', id: `in.(${reviewIds.join(',')})`, limit: '100' },
  });
  if (!Array.isArray(reviewRows)) throw new Error('Editorial review preflight returned an invalid response.');

  const byId = new Map(articleRows.map((row) => [row.id, row]));
  const bySlug = new Map(articleRows.map((row) => [row.slug, row]));
  const reviewsById = new Map(reviewRows.map((row) => [row.id, row]));
  const toImport = [];
  for (const article of publicFallbackArticles) {
    const rowById = byId.get(article.id);
    const rowBySlug = bySlug.get(article.slug);
    const reviewId = `snapshot-import-${article.id}`;
    const review = reviewsById.get(reviewId);
    if (!rowById && !rowBySlug) {
      if (review) throw new Error(`Import review ${reviewId} exists without its article; stop for manual review.`);
      toImport.push(article);
      continue;
    }
    if (!rowById || rowById !== rowBySlug || rowById.deleted_at
        || rowById.status !== 'published' || !sameArticle(rowById.payload, article)) {
      throw new Error(`Existing editorial row conflicts with snapshot identity/content for ${article.id}; nothing was overwritten.`);
    }
    if (!review || review.article_id !== article.id || review.editor_user_id !== user.id
        || review.payload?.action !== 'published') {
      throw new Error(`Existing article ${article.id} lacks the expected import audit row; stop for manual review.`);
    }
  }

  const siteRows = await request(supabaseUrl, '/rest/v1/editorial_site_content', {
    anonKey, accessToken, query: { select: 'id,payload', id: 'eq.global' },
  });
  if (!Array.isArray(siteRows) || siteRows.length !== 1 || !siteRows[0].payload?.settings
      || !Array.isArray(siteRows[0].payload.announcements)) {
    throw new Error('Editorial site-content singleton is absent or invalid; no content was written.');
  }
  const currentSite = siteRows[0].payload;
  const existingNotices = new Map(currentSite.announcements.map((item) => [item.id, item]));
  const noticesToAdd = [];
  for (const notice of publicFallbackAnnouncements) {
    const existing = existingNotices.get(notice.id);
    if (!existing) noticesToAdd.push(notice);
    else if (!sameAnnouncement(existing, notice)) {
      throw new Error(`Existing announcement ${notice.id} conflicts with snapshot; no content was overwritten.`);
    }
  }

  console.log(`Project ref: ${projectRef}`);
  console.log(`Source: lib/public-fallback.ts at ${SOURCE_COMMIT}`);
  console.log(`Articles: ${toImport.length} to insert; ${14 - toImport.length} exact published matches to skip.`);
  console.log(`Announcements: ${noticesToAdd.length} to append; ${2 - noticesToAdd.length} exact matches to keep.`);
  console.log(`Mode: ${mode === '--apply' ? 'APPLY' : 'DRY RUN'}`);
  if (mode === '--dry-run') return;

  for (const article of toImport) {
    const timestamp = new Date().toISOString();
    const reviewId = `snapshot-import-${article.id}`;
    const response = await request(supabaseUrl, '/rest/v1/rpc/save_editorial_change', {
      anonKey, accessToken, method: 'POST',
      body: {
        p_article: article,
        p_review: {
          id: reviewId,
          articleId: article.id,
          editorName: 'Ketua Editor',
          action: 'published',
          note: `Backfill kandungan asal daripada snapshot awam BBK (sumber ${SOURCE_COMMIT}).`,
          createdAt: timestamp,
        },
      },
    });
    if (response?.id !== article.id || response?.status !== 'published') {
      throw new Error(`RPC did not confirm published article ${article.id}; stop and inspect before retry.`);
    }
    console.log(`Imported article ${article.id}.`);
  }

  if (noticesToAdd.length > 0) {
    // Preserve current site settings and all unrelated notices. Production
    // apply requires writes frozen; re-read and compare before this singleton
    // update to refuse a concurrent editorial change.
    const latestRows = await request(supabaseUrl, '/rest/v1/editorial_site_content', {
      anonKey, accessToken, query: { select: 'id,payload', id: 'eq.global' },
    });
    if (!Array.isArray(latestRows) || latestRows.length !== 1 || !equalJson(latestRows[0].payload, currentSite)) {
      throw new Error('Site content changed during import; articles already committed remain safe, announcements were not written.');
    }
    const payload = {
      ...currentSite,
      announcements: [...currentSite.announcements, ...noticesToAdd],
    };
    const saved = await request(supabaseUrl, '/rest/v1/rpc/save_editorial_site_content', {
      anonKey, accessToken, method: 'POST', body: { p_payload: payload },
    });
    if (!saved || !equalJson(saved.announcements, payload.announcements)) {
      throw new Error('Announcement RPC response did not confirm the complete list; inspect before retry.');
    }
    console.log(`Imported ${noticesToAdd.length} announcements.`);
  }
  console.log('Snapshot backfill completed. Rerun in --dry-run mode to verify it is idempotent.');
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : 'Unexpected importer failure.');
});
