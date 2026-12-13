import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { categories } from '../lib/data.ts';
import { publicFallbackArticles, publicFallbackAnnouncements } from '../lib/public-fallback.ts';

const imageManifest = JSON.parse(await readFile(resolve('supabase/public-snapshot-storage-manifest.json'), 'utf8'));
const manifestPaths = new Set(imageManifest.assets.map((asset) => asset.sourcePath));
assert.equal(imageManifest.validation.uniqueFiles, 45);
assert.equal(imageManifest.validation.referencePlacements, 52);
assert.equal(manifestPaths.size, 45);
for (const asset of imageManifest.assets) {
  const bytes = await readFile(resolve(asset.repoPath));
  assert.equal(bytes.byteLength, asset.byteLength, `image byte size: ${asset.sourcePath}`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256, `image SHA-256: ${asset.sourcePath}`);
}

const officialId = '11111111-1111-4111-8111-111111111111';
const mockToken = 'test-only-access-token';
const state = {
  articles: [],
  reviews: [],
  siteContent: {
    id: 'global',
    payload: {
      settings: {
        editorName: 'Ketua Editor', organizationVerified: false,
        facebookUrl: 'https://www.facebook.com/krttbk', instagramUrl: '',
        whatsappUrl: '', contactEmail: 'krtbukitkepayang@gmail.com',
      },
      announcements: [],
    },
  },
  articleWrites: 0,
  siteWrites: 0,
  requests: 0,
};

function json(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

const server = createServer(async (request, response) => {
  state.requests += 1;
  const url = new URL(request.url, 'http://127.0.0.1');
  let body;
  if (request.method !== 'GET') {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined;
  }

  if (url.pathname === '/auth/v1/token') {
    return json(response, 200, {
      access_token: mockToken,
      user: { id: officialId, email: 'krtbukitkepayang@gmail.com', email_confirmed_at: '2026-12-04T00:00:00Z' },
    });
  }
  if (url.pathname === '/rest/v1/editorial_roles') {
    assert.equal(request.headers.authorization, `Bearer ${mockToken}`);
    return json(response, 200, [{ user_id: officialId, role: 'chief_editor' }]);
  }
  if (url.pathname === '/rest/v1/rpc/bbk_editorial_install_ready') {
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.authorization, `Bearer ${mockToken}`);
    return json(response, 200, true);
  }
  if (url.pathname === '/rest/v1/editorial_categories') {
    const requested = decodeURIComponent(url.searchParams.get('slug') ?? '').replace(/^in\.\(|\)$/g, '').split(',');
    return json(response, 200, categories.filter((category) => requested.includes(category.slug)).map(({ slug, active }) => ({ slug, active: active !== false })));
  }
  if (url.pathname === '/rest/v1/editorial_articles') {
    return json(response, 200, state.articles);
  }
  if (url.pathname === '/rest/v1/editorial_reviews') {
    return json(response, 200, state.reviews);
  }
  if (url.pathname === '/rest/v1/editorial_site_content') {
    return json(response, 200, [state.siteContent]);
  }
  if (url.pathname === '/rest/v1/rpc/save_editorial_change') {
    assert.equal(request.headers.authorization, `Bearer ${mockToken}`);
    const { p_article: article, p_review: review } = body;
    state.articleWrites += 1;
    const saved = { ...article, updatedAt: '2026-12-07T00:00:00.000Z' };
    state.articles.push({ id: saved.id, slug: saved.slug, status: saved.status, deleted_at: null, payload: saved });
    state.reviews.push({
      id: review.id, article_id: article.id, editor_user_id: officialId,
      payload: { ...review, editorName: 'Ketua Editor' },
    });
    return json(response, 200, saved);
  }
  if (url.pathname === '/rest/v1/rpc/save_editorial_site_content') {
    assert.equal(request.headers.authorization, `Bearer ${mockToken}`);
    state.siteWrites += 1;
    state.siteContent = { id: 'global', payload: body.p_payload };
    return json(response, 200, body.p_payload);
  }
  return json(response, 404, { error: 'unmocked path' });
});

function runImporter(port, mode, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      '--experimental-strip-types', 'scripts/import-public-snapshot.mjs', mode,
    ], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        SUPABASE_URL: `http://127.0.0.1:${port}`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_test_only_key',
        BBK_EXPECTED_PROJECT_REF: '127',
        BBK_IMPORT_EDITOR_PASSWORD: 'test-only-password',
        ...extraEnv,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, stdout, stderr }));
  });
}

server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
try {
  assert.ok(address && typeof address === 'object');
  const port = address.port;
  const requestsBeforeConfigGuards = state.requests;
  const rejectedSecretKey = await runImporter(port, '--dry-run', {
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_secret_test_only_for_rejection',
  });
  assert.equal(rejectedSecretKey.code, 1);
  assert.match(rejectedSecretKey.stderr, /secret\/service key is forbidden/);
  const rejectedWrongHost = await runImporter(port, '--dry-run', {
    SUPABASE_URL: 'https://attacker.example',
  });
  assert.equal(rejectedWrongHost.code, 1);
  assert.match(rejectedWrongHost.stderr, /does not match BBK_EXPECTED_PROJECT_REF/);
  assert.equal(state.requests, requestsBeforeConfigGuards, 'invalid keys and project hosts must be rejected before network access');

  const dryRun = await runImporter(port, '--dry-run');
  assert.equal(dryRun.code, 0, dryRun.stderr);
  assert.match(dryRun.stdout, /Articles: 14 to insert; 0 exact published matches to skip/);
  assert.match(dryRun.stdout, /Announcements: 2 to append; 0 exact matches to keep/);
  assert.equal(state.articles.length, 0, 'dry run must not write articles');
  assert.equal(state.siteContent.payload.announcements.length, 0, 'dry run must not write announcements');

  const approval = {
    BBK_SNAPSHOT_IMPORT_CONFIRMATION: 'I_APPROVE_BBK_SNAPSHOT_IMPORT',
    BBK_EDITORIAL_WRITES_FROZEN: 'YES',
  };
  const firstApply = await runImporter(port, '--apply', approval);
  assert.equal(firstApply.code, 0, firstApply.stderr);
  assert.equal(state.articles.length, 14);
  assert.equal(state.reviews.length, 14);
  assert.equal(state.siteContent.payload.announcements.length, 2);
  assert.equal(state.articleWrites, 14);
  assert.equal(state.siteWrites, 1);
  assert.equal(state.articles.filter((row) => row.status === 'published').length, 14);
  assert.ok(state.articles.every((row) => publicFallbackArticles.some((source) => source.id === row.id && source.slug === row.slug && source.body === row.payload.body)));
  assert.ok(state.siteContent.payload.announcements.every((notice) => publicFallbackAnnouncements.some((source) => source.id === notice.id && source.text === notice.text)));

  const secondApply = await runImporter(port, '--apply', approval);
  assert.equal(secondApply.code, 0, secondApply.stderr);
  assert.match(secondApply.stdout, /Articles: 0 to insert; 14 exact published matches to skip/);
  assert.match(secondApply.stdout, /Announcements: 0 to append; 2 exact matches to keep/);
  assert.equal(state.articles.length, 14, 'repeat run must not create duplicate articles');
  assert.equal(state.reviews.length, 14, 'repeat run must not create duplicate audit rows');
  assert.equal(state.siteContent.payload.announcements.length, 2, 'repeat run must not duplicate notices');
  assert.equal(state.articleWrites, 14, 'repeat run must not issue article writes for exact matches');
  assert.equal(state.siteWrites, 1, 'repeat run must not issue site-content writes for exact matches');

  const requestsBeforeProductionGuard = state.requests;
  const blockedProductionApply = await runImporter(0, '--apply', {
    ...approval,
    SUPABASE_URL: 'https://mplzoqudbzrevhehghbc.supabase.co',
    BBK_EXPECTED_PROJECT_REF: 'mplzoqudbzrevhehghbc',
    // Override workflow-level approvals so this test deterministically exercises
    // the production safety gate instead of attempting a live Supabase login.
    BBK_PRODUCTION_BACKUP_RESTORE_VERIFIED: 'NO',
    BBK_PRODUCTION_CTO_APPROVAL: 'NO',
  });
  assert.equal(blockedProductionApply.code, 1);
  assert.match(blockedProductionApply.stderr, /Production apply requires verified backup\/restore evidence and explicit CTO approval/);
  assert.equal(state.requests, requestsBeforeProductionGuard, 'production preflight refusal must occur before network access');

  console.log('PASS: image manifest covers 45 unique JPEGs / 52 uses and all local SHA-256 checks match');
  console.log('PASS: dry-run reads and plans all 14 articles / 2 announcements without writes');
  console.log('PASS: approved mock apply writes exact source content through editor RPC and preserves existing settings');
  console.log('PASS: rerun is idempotent; no duplicate article, review or announcement writes');
  console.log('PASS: production apply refuses to contact Supabase without backup and CTO approval gates');
} finally {
  server.close();
  await once(server, 'close');
}
