import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Live Supabase acceptance runner. Intended for an isolated staging project only.
// It never creates Auth users and refuses the known production project ref.
const productionRef = 'mplzoqudbzrevhehghbc';
const supabaseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const expectedRef = process.env.BBK_EXPECTED_PROJECT_REF;
const appUrl = process.env.BBK_APP_URL;
const editorEmail = process.env.BBK_ACCEPTANCE_EDITOR_EMAIL;
const editorPassword = process.env.BBK_ACCEPTANCE_EDITOR_PASSWORD;
const stagingConfirmation = process.env.BBK_ACCEPTANCE_STAGING_CONFIRMATION;

function required(name, value) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

required('SUPABASE_URL', supabaseUrl);
required('NEXT_PUBLIC_SUPABASE_ANON_KEY', anonKey);
required('BBK_EXPECTED_PROJECT_REF', expectedRef);
required('BBK_APP_URL', appUrl);
required('BBK_ACCEPTANCE_EDITOR_EMAIL', editorEmail);
required('BBK_ACCEPTANCE_EDITOR_PASSWORD', editorPassword);
required('BBK_ACCEPTANCE_STAGING_CONFIRMATION', stagingConfirmation);
if (stagingConfirmation !== 'I_HAVE_VERIFIED_THIS_IS_NONPRODUCTION') throw new Error('Explicit non-production confirmation is required.');

const supabase = new URL(supabaseUrl);
const app = new URL(appUrl);
const projectRef = supabase.hostname.split('.')[0];
if (supabase.protocol !== 'https:' || app.protocol !== 'https:') throw new Error('SUPABASE_URL and BBK_APP_URL must use HTTPS.');
if (projectRef === productionRef || expectedRef === productionRef) throw new Error('Refusing to run acceptance mutations against the known production project.');
if (app.hostname.toLowerCase() === 'bbk.krtbukitkepayang.workers.dev') throw new Error('Refusing to request the known BBK production Worker hostname.');
if (projectRef !== expectedRef) throw new Error('SUPABASE_URL ref does not match BBK_EXPECTED_PROJECT_REF.');
if (editorEmail.trim().toLowerCase() !== 'krtbukitkepayang@gmail.com') throw new Error('Acceptance editor email must be the official Chief Editor address.');

const base = supabase.origin;
const appBase = app.origin;
const headers = (token = anonKey, more = {}) => ({ apikey: anonKey, Authorization: `Bearer ${token}`, ...more });
async function request(path, { token = anonKey, method = 'GET', body, headers: extra = {} } = {}) {
  const rawBody = Buffer.isBuffer(body) || body instanceof Uint8Array;
  const response = await fetch(`${base}${path}`, {
    method,
    headers: headers(token, { ...(body === undefined || rawBody ? {} : { 'content-type': 'application/json' }), ...extra }),
    ...(body === undefined ? {} : { body: typeof body === 'string' || rawBody ? body : JSON.stringify(body) }),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { response, data };
}
function check(condition, message) { assert.ok(condition, message); }
function pass(message) { console.log(`PASS: ${message}`); }
async function must(path, options = {}) {
  const result = await request(path, options);
  if (!result.response.ok) throw new Error(`${options.method ?? 'GET'} ${path} failed (${result.response.status}); response details withheld.`);
  return result.data;
}
async function rpc(name, args, token) {
  return must(`/rest/v1/rpc/${name}`, { method: 'POST', token, body: args });
}
async function cleanup(path, options, label) {
  try {
    const result = await request(path, options);
    if (!result.response.ok) {
      console.error(`CLEANUP WARNING: ${label} failed (${result.response.status}); operator review required.`);
      process.exitCode = 1;
    }
  } catch {
    console.error(`CLEANUP WARNING: ${label} request failed; operator review required.`);
    process.exitCode = 1;
  }
}
async function login(password) {
  return must('/auth/v1/token?grant_type=password', {
    method: 'POST', body: { email: editorEmail, password },
  });
}

const mediaId = `acceptance_${randomUUID().replaceAll('-', '')}`;
const articleId = `acceptance_${randomUUID().replaceAll('-', '')}`;
const slug = `bbk-acceptance-${randomUUID().slice(0, 8)}`;
const storagePath = `editorial/${randomUUID()}.png`;
let accessToken;
let originalSiteContent;
let mediaObjectCreated = false;
let mediaRowCreated = false;
let articleCreated = false;
let testSitePayload;

async function saveArticle(status, title, action, token) {
  const timestamp = new Date().toISOString();
  const article = {
    id: articleId, slug, title, summary: 'Rekod penerimaan sementara untuk staging.',
    body: 'Kandungan ujian acceptance; jangan diterbitkan di produksi.',
    category: 'berita-komuniti', reporterId: 'chief-editor', reporterName: 'Ketua Editor',
    heroImage: '/images/ruang-komuniti.jpg', imageCredit: 'Ujian staging', additionalImages: [],
    coverageDate: timestamp.slice(0, 10), createdAt: timestamp, updatedAt: timestamp, status,
    publishedAt: status === 'published' ? timestamp : undefined,
    sources: 'Nota ujian dalaman — bukan sumber sebenar.', publicSources: 'Ujian penerimaan staging',
    editorPick: false, lead: false, specialReport: false, photoStory: false, sponsored: false,
  };
  const review = {
    id: `acceptance_${randomUUID().replaceAll('-', '')}`, articleId,
    editorName: 'Ujian Acceptance', action, note: `Test case ${action}; staging only.`, createdAt: timestamp,
  };
  const saved = await rpc('save_editorial_change', { p_article: article, p_review: review }, token);
  articleCreated = true;
  return saved;
}

try {
  const auth = await login(editorPassword);
  accessToken = auth.access_token;
  check(auth.user?.email?.toLowerCase() === editorEmail.trim().toLowerCase(), 'Supabase Auth signs in the official Chief Editor account.');
  check(Boolean(auth.user?.email_confirmed_at), 'Chief Editor email is confirmed.');
  pass('Chief Editor login and confirmed-email check');

  const roleRows = await must(`/rest/v1/editorial_roles?select=role&user_id=eq.${encodeURIComponent(auth.user.id)}`, { token: accessToken });
  check(roleRows.some((row) => row.role === 'chief_editor'), 'official user has chief_editor role row');
  pass('Chief Editor role is present in the editorial role table');

  const anonPrivate = await request('/rest/v1/editorial_articles?select=id&limit=1');
  check(!anonPrivate.response.ok, 'anonymous direct read of private editorial table is denied');
  const anonRpc = await request('/rest/v1/rpc/save_editorial_change', { method: 'POST', body: { p_article: {}, p_review: {} } });
  check(!anonRpc.response.ok, 'anonymous EXECUTE on article mutation RPC is denied');
  pass('unauthorized anonymous table and RPC access is denied');

  const draft = await saveArticle('draft', 'BBK Acceptance Draft', 'edited', accessToken);
  check(draft?.id === articleId && draft.status === 'draft', 'new article persisted as draft');
  const edited = await saveArticle('draft', 'BBK Acceptance Edited', 'edited', accessToken);
  check(edited?.title === 'BBK Acceptance Edited', 'saved draft can be edited and read back');
  pass('create draft and edit persisted article');

  const published = await saveArticle('published', 'BBK Acceptance Published', 'published', accessToken);
  check(published?.status === 'published', 'article published through the actual Supabase RPC');
  const publicRows = await must(`/rest/v1/public_editorial_articles?select=slug,payload&slug=eq.${encodeURIComponent(slug)}`);
  check(publicRows.some((row) => row.slug === slug && row.payload.title === 'BBK Acceptance Published'), 'published article is in the anonymous public projection');
  const appApi = await fetch(`${appBase}/api/editorial/articles`, { cache: 'no-store' });
  check(appApi.ok, 'staging application public articles API responds');
  const appArticles = await appApi.json();
  check(appArticles.articles?.some((row) => row.slug === slug), 'staging app API exposes the published test article');
  const portalPage = await fetch(`${appBase}/berita/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  check(portalPage.ok && (await portalPage.text()).includes('BBK Acceptance Published'), 'staging public article page renders the test headline');
  pass('publish and verify article in Supabase public view, app API, and portal page');

  const savedContent = await must('/rest/v1/editorial_site_content?select=payload&id=eq.global', { token: accessToken });
  check(savedContent.length === 1, 'editorial site-content singleton is readable by Chief Editor');
  originalSiteContent = savedContent[0].payload;
  const testAnnouncement = {
    id: `acceptance_${randomUUID().replaceAll('-', '')}`, text: `Ujian staging ${slug}`,
    articleSlug: slug, active: true, priority: 'important', createdAt: new Date().toISOString(),
  };
  testSitePayload = {
    settings: { ...originalSiteContent.settings, editorName: `${originalSiteContent.settings.editorName} · Ujian` .slice(0, 120) },
    announcements: [testAnnouncement, ...originalSiteContent.announcements],
  };
  await rpc('save_editorial_site_content', { p_payload: testSitePayload }, accessToken);
  let publicContent = await must('/rest/v1/public_site_content?select=payload');
  check(publicContent[0]?.payload?.settings?.editorName === testSitePayload.settings.editorName, 'changed portal setting is publicly projected');
  check(publicContent[0]?.payload?.announcements?.some((item) => item.id === testAnnouncement.id), 'active announcement appears in public projection');
  const inactivePayload = { ...testSitePayload, announcements: testSitePayload.announcements.map((item) => item.id === testAnnouncement.id ? { ...item, active: false } : item) };
  await rpc('save_editorial_site_content', { p_payload: inactivePayload }, accessToken);
  publicContent = await must('/rest/v1/public_site_content?select=payload');
  check(!publicContent[0]?.payload?.announcements?.some((item) => item.id === testAnnouncement.id), 'inactive announcement is hidden from public projection');
  testSitePayload = inactivePayload;
  pass('save portal setting and announcement; inactive notice is filtered publicly');

  const storageProbe = await request('/storage/v1/object/list/newsroom-media', {
    method: 'POST', token: accessToken, body: { prefix: 'editorial', limit: 1, offset: 0, sortBy: { column: 'name', order: 'asc' } },
  });
  check(storageProbe.response.ok, 'Chief Editor can reach configured Storage bucket');
  // Tiny valid 1x1 PNG; no executable or user-supplied content is uploaded.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lHcAAAAASUVORK5CYII=', 'base64');
  const upload = await request(`/storage/v1/object/newsroom-media/${storagePath}`, {
    method: 'POST', token: accessToken, body: png,
    headers: { 'content-type': 'image/png', 'x-upsert': 'false' },
  });
  check(upload.response.ok, 'Chief Editor can upload an allowed PNG object');
  mediaObjectCreated = true;
  const publicImage = await fetch(`${base}/storage/v1/object/public/newsroom-media/${storagePath}`);
  check(publicImage.ok, 'uploaded public image can be read anonymously');
  const mediaAsset = {
    id: mediaId, name: 'BBK Acceptance PNG', type: 'image',
    url: `${base}/storage/v1/object/public/newsroom-media/${storagePath}`, storagePath,
    credit: 'Ujian staging', category: 'berita-komuniti', createdAt: new Date().toISOString(), localOnly: false,
  };
  const metadata = await request('/rest/v1/editorial_media', {
    token: accessToken, method: 'POST', body: { id: mediaId, payload: mediaAsset, deleted_at: null },
    headers: { Prefer: 'return=representation' },
  });
  check(metadata.response.ok, 'Chief Editor can persist media metadata');
  mediaRowCreated = true;
  pass('Storage upload, anonymous read, and media metadata persistence');

  await must('/auth/v1/logout', { token: accessToken, method: 'POST' });
  const secondLogin = await login(editorPassword);
  accessToken = secondLogin.access_token;
  check(secondLogin.user?.id === auth.user.id, 'Chief Editor can log in again after logout');
  const persistentArticle = await must(`/rest/v1/editorial_articles?select=payload&id=eq.${encodeURIComponent(articleId)}`, { token: accessToken });
  check(persistentArticle[0]?.payload?.title === 'BBK Acceptance Published', 'article remains after logout and re-login');
  const persistentSiteContent = await must('/rest/v1/editorial_site_content?select=payload&id=eq.global', { token: accessToken });
  check(persistentSiteContent[0]?.payload?.settings?.editorName === testSitePayload.settings.editorName, 'portal settings remain after logout and re-login');
  const persistentMedia = await must(`/rest/v1/editorial_media?select=id&id=eq.${encodeURIComponent(mediaId)}`, { token: accessToken });
  check(persistentMedia.length === 1, 'media metadata remains after logout and re-login');
  pass('logout, login again, and verify data persistence');

  await saveArticle('draft', 'BBK Acceptance Unpublished', 'edited', accessToken);
  const hiddenAfterUnpublish = await must(`/rest/v1/public_editorial_articles?select=slug&slug=eq.${encodeURIComponent(slug)}`);
  check(hiddenAfterUnpublish.length === 0, 'unpublished draft is absent from public projection');
  await saveArticle('archived', 'BBK Acceptance Archived', 'archived', accessToken);
  const hiddenAfterArchive = await must(`/rest/v1/public_editorial_articles?select=slug&slug=eq.${encodeURIComponent(slug)}`);
  check(hiddenAfterArchive.length === 0, 'archived article is absent from public projection');
  pass('unpublish and archive hide article from public projection');

  const optionalUnauthorizedEmail = process.env.BBK_ACCEPTANCE_UNAUTHORIZED_EMAIL;
  const optionalUnauthorizedPassword = process.env.BBK_ACCEPTANCE_UNAUTHORIZED_PASSWORD;
  if (optionalUnauthorizedEmail && optionalUnauthorizedPassword) {
    check(optionalUnauthorizedEmail.trim().toLowerCase() !== editorEmail.trim().toLowerCase(), 'optional negative-test identity is distinct from Chief Editor');
    const other = await must('/auth/v1/token?grant_type=password', {
      method: 'POST', body: { email: optionalUnauthorizedEmail, password: optionalUnauthorizedPassword },
    });
    const denied = await request('/rest/v1/editorial_articles?select=id&limit=1', { token: other.access_token });
    const deniedRpc = await request('/rest/v1/rpc/save_editorial_change', {
      token: other.access_token, method: 'POST', body: { p_article: {}, p_review: {} },
    });
    const privateReadDenied = !denied.response.ok || (Array.isArray(denied.data) && denied.data.length === 0);
    check(privateReadDenied && !deniedRpc.response.ok, 'authenticated non-editor gets no private rows and cannot call mutation RPC');
    pass('authenticated non-editor is denied private table and RPC access');
    await must('/auth/v1/logout', { token: other.access_token, method: 'POST' });
  } else {
    console.log('SKIP: authenticated non-editor denial (no pre-existing non-editor staging credentials supplied; no user was created).');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Acceptance test failed.');
  process.exitCode = 1;
} finally {
  if (accessToken) {
    if (articleCreated) {
      await cleanup('/rest/v1/rpc/delete_editorial_article', {
        token: accessToken, method: 'POST', body: { p_article_id: articleId, p_note: 'Pembersihan automatik ujian acceptance staging.' },
      }, 'soft-delete test article');
    }
    if (mediaRowCreated) {
      await cleanup(`/rest/v1/editorial_media?id=eq.${encodeURIComponent(mediaId)}`, {
        token: accessToken, method: 'PATCH', body: { deleted_at: new Date().toISOString() },
        headers: { Prefer: 'return=minimal' },
      }, 'hide test media metadata');
    }
    if (mediaObjectCreated) {
      await cleanup(`/storage/v1/object/newsroom-media/${storagePath}`, { token: accessToken, method: 'DELETE' }, 'remove temporary test image');
    }
    if (originalSiteContent) {
      const restored = await request('/rest/v1/rpc/save_editorial_site_content', {
        token: accessToken, method: 'POST', body: { p_payload: originalSiteContent },
      });
      if (!restored.response.ok) {
        console.error('CLEANUP WARNING: original site settings/announcements were not restored; operator review required.');
        process.exitCode = 1;
      }
    }
    await cleanup('/auth/v1/logout', { token: accessToken, method: 'POST' }, 'logout test session');
  }
}
