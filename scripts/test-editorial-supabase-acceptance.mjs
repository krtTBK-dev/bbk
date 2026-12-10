import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createActiveChiefSession } from './staging-active-chief-session.mjs';

// Live Supabase acceptance runner. Intended for an isolated staging project only.
// Optional ephemeral non-editor Auth identity creation is allowed only on the pinned BBK staging project and is deleted in finally.
const productionRef = 'mplzoqudbzrevhehghbc';
const supabaseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const expectedRef = process.env.BBK_EXPECTED_PROJECT_REF;
const appUrl = process.env.BBK_APP_URL;
let editorEmail = '';
const serviceRoleKey = process.env.BBK_ACCEPTANCE_SERVICE_ROLE_KEY;
const assistantEmail = process.env.BBK_ACCEPTANCE_ASSISTANT_EMAIL;
const assistantPassword = process.env.BBK_ACCEPTANCE_ASSISTANT_PASSWORD;
const journalistEmail = process.env.BBK_ACCEPTANCE_JOURNALIST_EMAIL;
const journalistPassword = process.env.BBK_ACCEPTANCE_JOURNALIST_PASSWORD;
const stagingConfirmation = process.env.BBK_ACCEPTANCE_STAGING_CONFIRMATION;
const enableEphemeralNonEditor = process.env.BBK_ACCEPTANCE_EPHEMERAL_NON_EDITOR === 'true';
if (process.env.BBK_ACCEPTANCE_EPHEMERAL_NON_EDITOR && !['true', 'false'].includes(process.env.BBK_ACCEPTANCE_EPHEMERAL_NON_EDITOR)) {
  throw new Error('BBK_ACCEPTANCE_EPHEMERAL_NON_EDITOR must be exactly true or false.');
}

function required(name, value) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

required('SUPABASE_URL', supabaseUrl);
required('NEXT_PUBLIC_SUPABASE_ANON_KEY', anonKey);
required('BBK_EXPECTED_PROJECT_REF', expectedRef);
required('BBK_APP_URL', appUrl);
required('BBK_ACCEPTANCE_SERVICE_ROLE_KEY', serviceRoleKey);
required('BBK_ACCEPTANCE_STAGING_CONFIRMATION', stagingConfirmation);
if (stagingConfirmation !== 'I_HAVE_VERIFIED_THIS_IS_NONPRODUCTION') throw new Error('Explicit non-production confirmation is required.');

const supabase = new URL(supabaseUrl);
const app = new URL(appUrl);
const projectRef = supabase.hostname.split('.')[0];
if (supabase.protocol !== 'https:' || app.protocol !== 'https:') throw new Error('SUPABASE_URL and BBK_APP_URL must use HTTPS.');
if (projectRef === productionRef || expectedRef === productionRef) throw new Error('Refusing to run acceptance mutations against the known production project.');
if (app.hostname.toLowerCase() === 'bbk.krtbukitkepayang.workers.dev') throw new Error('Refusing to request the known BBK production Worker hostname.');
if (projectRef !== expectedRef) throw new Error('SUPABASE_URL ref does not match BBK_EXPECTED_PROJECT_REF.');
if (enableEphemeralNonEditor && projectRef !== 'xoilwpfffnhzemvftwxs') {
  throw new Error('Ephemeral non-editor identity creation is locked to the dedicated BBK staging project.');
}
const productionIdentity = 'krtbukitkepayang@gmail.com';
if ([assistantEmail, journalistEmail].some((email) => email?.trim().toLowerCase() === productionIdentity)) {
  throw new Error('Production identity is explicitly forbidden in staging acceptance; use approved staging-only accounts.');
}
if (Boolean(assistantEmail) !== Boolean(assistantPassword)) throw new Error('Supply both Assistant email and password, or neither.');
if (Boolean(journalistEmail) !== Boolean(journalistPassword)) throw new Error('Supply both Journalist email and password, or neither.');
if (journalistEmail && [editorEmail, assistantEmail].some((email) => email?.trim().toLowerCase() === journalistEmail.trim().toLowerCase())) throw new Error('Journalist identity must differ from editor identities.');
if (process.env.BBK_ACCEPTANCE_REQUIRE_ALL_ROLES === 'true' && (!assistantEmail || !journalistEmail)) {
  throw new Error('The staging acceptance gate requires pre-provisioned Chief, Assistant, and Journalist test identities.');
}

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
async function loginIdentity(email, password) {
  return must('/auth/v1/token?grant_type=password', {
    method: 'POST', body: { email, password },
  });
}

const mediaId = `acceptance_${randomUUID().replaceAll('-', '')}`;
const articleId = `acceptance_${randomUUID().replaceAll('-', '')}`;
const slug = `bbk-acceptance-${randomUUID().slice(0, 8)}`;
const storagePath = `editorial/${randomUUID()}.png`;
const storageDeletePath = `editorial/${randomUUID()}.png`;
const assistantStoragePath = `editorial/${randomUUID()}.png`;
const journalistStoragePath = `editorial/${randomUUID()}.png`;
const journalistArticleId = `acceptance_${randomUUID().replaceAll('-', '')}`;
const journalistArticleSlug = `bbk-writer-acceptance-${randomUUID().slice(0, 8)}`;
const journalistDraftId = `acceptance_${randomUUID().replaceAll('-', '')}`;
const journalistDraftSlug = `bbk-writer-draft-${randomUUID().slice(0, 8)}`;
let accessToken;
let assistantToken;
let journalistToken;
let nonEditorUserId = '';
let nonEditorToken = '';
let originalSiteContent;
let mediaObjectCreated = false;
let mediaDeleteObjectCreated = false;
let mediaRowCreated = false;
let articleCreated = false;
let assistantStorageCreated = false;
let journalistStorageCreated = false;
let journalistArticleCreated = false;
let journalistDraftCreated = false;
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
    sources: 'INTERNAL ACCEPTANCE SOURCE — MUST NOT BE PUBLIC.', imageSourceUrl: 'https://private.example/source.jpg',
    publicSources: 'Ujian penerimaan staging', reviewNote: 'PRIVATE REVIEW NOTE — MUST NOT BE PUBLIC.',
    reporterId: 'private-reporter-id', editorFlags: ['internal-only'],
    editorPick: false, lead: false, specialReport: false, photoStory: false, sponsored: false,
    quote: { text: 'Petikan awam', speaker: 'Ujian', designation: 'Penerimaan', privateExtra: 'must-not-leak' },
    recordMeta: { jenis: 'Ujian awam', penganjur: 'BBK', privateExtra: 'must-not-leak' },
  };
  const review = {
    id: `acceptance_${randomUUID().replaceAll('-', '')}`, articleId,
    editorName: 'Ujian Acceptance', action, note: `Test case ${action}; staging only.`, createdAt: timestamp,
  };
  const saved = await rpc('save_editorial_change', { p_article: article, p_review: review }, token);
  articleCreated = true;
  return saved;
}

let chiefSession;
let secondChiefSession;

try {
  chiefSession = await createActiveChiefSession({
    supabaseUrl: supabase.origin,
    anonKey,
    serviceRoleKey,
    expectedProjectRef: expectedRef,
  });
  editorEmail = chiefSession.user.email.toLowerCase();
  accessToken = chiefSession.session.access_token;
  const auth = { access_token: accessToken, user: chiefSession.user };
  check(auth.user?.email?.toLowerCase() === editorEmail, 'Supabase Auth signs in the single active staging Chief Editor.');
  check(Boolean(auth.user?.email_confirmed_at), 'Chief Editor email is confirmed.');
  if (editorEmail === productionIdentity) throw new Error('The active Chief Editor email matches the production-only identity.');
  if (assistantEmail && assistantEmail.trim().toLowerCase() === editorEmail) throw new Error('Assistant identity must differ from Chief identity.');
  if (journalistEmail && journalistEmail.trim().toLowerCase() === editorEmail) throw new Error('Journalist identity must differ from Chief identity.');
  pass('Chief Editor one-time session and confirmed-email check');

  const roleRows = await must(`/rest/v1/editorial_roles?select=role&user_id=eq.${encodeURIComponent(auth.user.id)}`, { token: accessToken });
  check(roleRows.some((row) => row.role === 'chief_editor'), 'official user has chief_editor role row');
  pass('Chief Editor role is present in the editorial role table');

  const anonPrivate = await request('/rest/v1/editorial_articles?select=id&limit=1');
  check(!anonPrivate.response.ok, 'anonymous direct read of private editorial table is denied');
  const anonRpc = await request('/rest/v1/rpc/save_editorial_change', { method: 'POST', body: { p_article: {}, p_review: {} } });
  check(!anonRpc.response.ok, 'anonymous EXECUTE on article mutation RPC is denied');
  for (const privateSchema of ['bbk_internal', 'bbk_public_projection']) {
    const privateSchemaRequest = await request('/rest/v1/editorial_articles?select=id&limit=1', {
      headers: { 'Accept-Profile': privateSchema },
    });
    check(!privateSchemaRequest.response.ok, `${privateSchema} remains outside PostgREST exposed schemas`);
  }
  pass('unauthorized anonymous table/RPC access is denied and privileged projection schemas are not exposed');

  const draft = await saveArticle('draft', 'BBK Acceptance Draft', 'edited', accessToken);
  check(draft?.id === articleId && draft.status === 'draft', 'new article persisted as draft');
  const edited = await saveArticle('draft', 'BBK Acceptance Edited', 'edited', accessToken);
  check(edited?.title === 'BBK Acceptance Edited', 'saved draft can be edited and read back');
  pass('create draft and edit persisted article');

  const published = await saveArticle('published', 'BBK Acceptance Published', 'published', accessToken);
  check(published?.status === 'published', 'article published through the actual Supabase RPC');
  const publicRows = await must(`/rest/v1/public_editorial_articles?select=slug,payload&slug=eq.${encodeURIComponent(slug)}`);
  const projectedArticle = publicRows.find((row) => row.slug === slug);
  check(projectedArticle?.payload.title === 'BBK Acceptance Published', 'published article is in the anonymous public projection');
  for (const privateKey of ['sources','imageSourceUrl','reviewNote','reporterId','editorFlags']) {
    check(!(privateKey in projectedArticle.payload), `anonymous public projection excludes ${privateKey}`);
  }
  check(projectedArticle.payload.quote?.privateExtra === undefined, 'public quote projection excludes unknown nested keys');
  check(projectedArticle.payload.recordMeta?.privateExtra === undefined, 'public recordMeta projection excludes unknown nested keys');
  const publicCategories = await must('/rest/v1/public_editorial_categories?select=id,slug&limit=1');
  check(publicCategories.length === 1, 'anonymous can read safe active category projection');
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
  check(storageProbe.response.ok, 'Chief Editor can list the configured newsroom-media bucket.');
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
  // Public buckets allow reads by a known URL, but RLS must still prevent
  // anonymous enumeration. Storage may return HTTP 200 with an empty array
  // when RLS filters every object, so assert that this uploaded object is absent.
  const anonymousList = await request('/storage/v1/object/list/newsroom-media', {
    method: 'POST', body: { prefix: 'editorial', search: storagePath.split('/').at(-1), limit: 10, offset: 0, sortBy: { column: 'name', order: 'asc' } },
  });
  const anonymousItems = Array.isArray(anonymousList.data) ? anonymousList.data : [];
  check(!anonymousList.response.ok
    || (Array.isArray(anonymousList.data) && !anonymousItems.some((item) => item.name === storagePath.split('/').at(-1))),
  'anonymous users cannot enumerate the uploaded object even though its public URL is readable.');
  const editorUpsert = await request(`/storage/v1/object/newsroom-media/${storagePath}`, {
    method: 'POST', token: accessToken, body: png,
    headers: { 'content-type': 'image/png', 'x-upsert': 'true' },
  });
  check(editorUpsert.response.ok, 'Chief Editor can update/upsert a newsroom-media object.');
  const deleteUpload = await request(`/storage/v1/object/newsroom-media/${storageDeletePath}`, {
    method: 'POST', token: accessToken, body: png,
    headers: { 'content-type': 'image/png', 'x-upsert': 'false' },
  });
  check(deleteUpload.response.ok, 'Chief Editor can upload an object for delete acceptance.');
  mediaDeleteObjectCreated = true;
  const editorDelete = await request(`/storage/v1/object/newsroom-media/${storageDeletePath}`, { method: 'DELETE', token: accessToken });
  check(editorDelete.response.ok, 'Chief Editor can delete a newsroom-media object.');
  mediaDeleteObjectCreated = false;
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

  await must('/auth/v1/logout?scope=local', { token: accessToken, method: 'POST' });
  secondChiefSession = await createActiveChiefSession({
    supabaseUrl: supabase.origin,
    anonKey,
    serviceRoleKey,
    expectedProjectRef: expectedRef,
  });
  accessToken = secondChiefSession.session.access_token;
  check(secondChiefSession.user.id === auth.user.id, 'Chief Editor can obtain a fresh local session after logout');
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

  if (enableEphemeralNonEditor) {
    const nonEditorEmail = `bbk-non-editor-${randomUUID()}@example.invalid`;
    const nonEditorPassword = `BBK-${randomUUID().replaceAll('-', '').slice(0, 16)}-${randomUUID().replaceAll('-', '').slice(0, 16)}!`;
    const created = await request('/auth/v1/admin/users', {
      token: serviceRoleKey,
      method: 'POST',
      headers: { apikey: serviceRoleKey },
      body: {
        email: nonEditorEmail,
        password: nonEditorPassword,
        email_confirm: true,
        user_metadata: { display_name: 'BBK Ephemeral Non-Editor Acceptance' },
      },
    });
    const createdUser = created.data?.user ?? created.data;
    if (!created.response.ok || typeof createdUser?.id !== 'string') {
      throw new Error(`Staging-only ephemeral non-editor creation failed (${created.response.status}); response details withheld.`);
    }
    nonEditorUserId = createdUser.id;

    const other = await loginIdentity(nonEditorEmail, nonEditorPassword);
    nonEditorToken = other.access_token;
    check(Boolean(other.user?.email_confirmed_at), 'ephemeral non-editor Auth identity is confirmed');

    const roleRows = await request(
      `/rest/v1/editorial_roles?select=user_id&user_id=eq.${encodeURIComponent(nonEditorUserId)}`,
      { token: serviceRoleKey, headers: { apikey: serviceRoleKey } },
    );
    check(roleRows.response.ok && Array.isArray(roleRows.data) && roleRows.data.length === 0,
      'ephemeral Auth identity has no editorial role row');

    const editorPredicate = await request('/rest/v1/rpc/is_bbk_editor', {
      token: nonEditorToken, method: 'POST', body: {},
    });
    check(editorPredicate.response.ok && editorPredicate.data === false,
      'authenticated user without an editorial role fails the editor predicate');

    const denied = await request('/rest/v1/editorial_articles?select=id&limit=1', { token: nonEditorToken });
    const deniedRpc = await request('/rest/v1/rpc/save_editorial_change', {
      token: nonEditorToken, method: 'POST', body: { p_article: {}, p_review: {} },
    });
    const privateReadDenied = !denied.response.ok || (Array.isArray(denied.data) && denied.data.length === 0);
    check(privateReadDenied && !deniedRpc.response.ok,
      'authenticated non-editor gets no private rows and cannot call mutation RPC');

    await must('/auth/v1/logout?scope=local', { token: nonEditorToken, method: 'POST' });
    nonEditorToken = '';
    pass('authenticated non-editor is denied editor predicate, private table and mutation RPC access');
  } else {
    console.log('SKIP: ephemeral authenticated non-editor denial (explicit staging-only gate is disabled).');
  }

  if (assistantEmail) {
    const assistant = await loginIdentity(assistantEmail, assistantPassword);
    assistantToken = assistant.access_token;
    check(Boolean(assistant.user?.email_confirmed_at), 'Assistant Auth identity is confirmed.');
    const assistantRoles = await must(`/rest/v1/editorial_roles?select=role,status&user_id=eq.${encodeURIComponent(assistant.user.id)}`, { token: assistantToken });
    check(assistantRoles.some((row) => row.role === 'assistant_chief_editor' && row.status === 'active'), 'Assistant has active database role.');
    check(await rpc('is_bbk_editor', {}, assistantToken) === true, 'Assistant receives editor operational predicate.');
    check(await rpc('is_bbk_chief_editor', {}, assistantToken) === false, 'Assistant is not granted Chief hierarchy predicate.');
    const hierarchyAttempt = await request('/rest/v1/rpc/bbk_invite_assistant_chief', {
      token: assistantToken, method: 'POST', body: { p_email: `denied-${randomUUID()}@example.invalid` },
    });
    check(!hierarchyAttempt.response.ok, 'Assistant cannot invite or replace the Chief/Assistant hierarchy.');
    await rpc('save_editorial_site_content', { p_payload: testSitePayload }, assistantToken);
    pass('real Assistant JWT: confirmed identity, active role, same editor predicate, hierarchy restriction and shared editor RPC');

    const pngAssistant = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lHcAAAAASUVORK5CYII=', 'base64');
    const assistantUpload = await request(`/storage/v1/object/newsroom-media/${assistantStoragePath}`, {
      method: 'POST', token: assistantToken, body: pngAssistant,
      headers: { 'content-type': 'image/png', 'x-upsert': 'false' },
    });
    check(assistantUpload.response.ok, 'Assistant can upload through the editor Storage policy.');
    assistantStorageCreated = true;
    const assistantUpsert = await request(`/storage/v1/object/newsroom-media/${assistantStoragePath}`, {
      method: 'POST', token: assistantToken, body: pngAssistant,
      headers: { 'content-type': 'image/png', 'x-upsert': 'true' },
    });
    check(assistantUpsert.response.ok, 'Assistant can update/upsert a shared newsroom-media object.');
    const assistantDelete = await request(`/storage/v1/object/newsroom-media/${assistantStoragePath}`, { method: 'DELETE', token: assistantToken });
    check(assistantDelete.response.ok, 'Assistant can delete a shared newsroom-media object.');
    assistantStorageCreated = false;
    pass('real Assistant JWT has same upload/update/delete Storage capability as Chief');
  } else {
    console.log('SKIP: Assistant Auth/RBAC/Storage acceptance (no pre-existing Assistant credentials supplied; no account was created).');
  }

  if (journalistEmail) {
    const journalist = await loginIdentity(journalistEmail, journalistPassword);
    journalistToken = journalist.access_token;
    check(Boolean(journalist.user?.email_confirmed_at), 'Journalist Auth identity is confirmed.');
    const journalistRoles = await must(`/rest/v1/editorial_roles?select=role,status&user_id=eq.${encodeURIComponent(journalist.user.id)}`, { token: journalistToken });
    check(journalistRoles.some((row) => row.role === 'journalist' && row.status === 'active'), 'Journalist has active database role.');
    check(await rpc('is_bbk_journalist', {}, journalistToken) === true, 'active Journalist database predicate is true.');
    check(await rpc('is_bbk_editor', {}, journalistToken) === false, 'Journalist is not an editor.');

    const now = new Date().toISOString();
    const writerDraft = {
      id: journalistDraftId, slug: journalistDraftSlug, title: 'BBK Writer Acceptance Draft',
      summary: 'Draf wartawan ujian staging.', body: 'Kandungan ujian; jangan diterbitkan.',
      category: 'berita-komuniti', reporterId: 'client-spoof', reporterName: 'Client Spoof',
      status: 'published', createdAt: now, updatedAt: now,
    };
    const savedWriterDraft = await rpc('bbk_save_journalist_article', { p_article: writerDraft, p_action: 'save_draft' }, journalistToken);
    journalistDraftCreated = true;
    check(savedWriterDraft?.status === 'draft' && savedWriterDraft.reporterId === journalist.user.id,
      'journalist save assigns author and draft state from the server, not request payload');
    const ownArticleRows = await must(`/rest/v1/editorial_articles?select=id,author_user_id,status&id=eq.${encodeURIComponent(journalistDraftId)}`, { token: journalistToken });
    check(ownArticleRows.length === 1 && ownArticleRows[0].author_user_id === journalist.user.id, 'PostgREST RLS exposes the journalist own article.');
    const otherAuthorRows = await must(`/rest/v1/editorial_articles?select=id&id=eq.${encodeURIComponent(articleId)}`, { token: journalistToken });
    check(otherAuthorRows.length === 0, 'PostgREST RLS hides the Chief test article from the Journalist.');

    const editorWrite = await request('/rest/v1/rpc/save_editorial_change', {
      token: journalistToken, method: 'POST', body: { p_article: {}, p_review: {} },
    });
    check(!editorWrite.response.ok, 'Journalist cannot call the editor approval/publish RPC.');
    const publishAttempt = await request('/rest/v1/rpc/bbk_save_journalist_article', {
      token: journalistToken, method: 'POST', body: { p_article: writerDraft, p_action: 'publish' },
    });
    check(!publishAttempt.response.ok, 'Journalist cannot publish using the own-article RPC.');

    const writerSubmission = { ...writerDraft, id: journalistArticleId, slug: journalistArticleSlug, title: 'BBK Writer Acceptance Submission' };
    const writerSubmitted = await rpc('bbk_save_journalist_article', { p_article: writerSubmission, p_action: 'submit' }, journalistToken);
    journalistArticleCreated = true;
    check(writerSubmitted?.status === 'pending_review', 'Journalist submission enters pending_review, not published.');
    const deleteWriterDraft = await request('/rest/v1/rpc/bbk_delete_journalist_article', {
      token: journalistToken, method: 'POST', body: { p_article_id: journalistDraftId, p_note: 'Acceptance cleanup draft' },
    });
    check(deleteWriterDraft.response.ok && deleteWriterDraft.data === true, 'Journalist can delete only own draft via server RPC.');
    journalistDraftCreated = false;

    const writerPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lHcAAAAASUVORK5CYII=', 'base64');
    const writerUpload = await request(`/storage/v1/object/newsroom-media/${journalistStoragePath}`, {
      method: 'POST', token: journalistToken, body: writerPng,
      headers: { 'content-type': 'image/png', 'x-upsert': 'false' },
    });
    if (writerUpload.response.ok) journalistStorageCreated = true;
    check(!writerUpload.response.ok, 'Journalist cannot upload to editor-only Storage.');
    const writerUpsert = await request(`/storage/v1/object/newsroom-media/${storagePath}`, {
      method: 'POST', token: journalistToken, body: writerPng,
      headers: { 'content-type': 'image/png', 'x-upsert': 'true' },
    });
    check(!writerUpsert.response.ok, 'Journalist cannot update an existing editor media object.');
    const writerDelete = await request(`/storage/v1/object/newsroom-media/${storagePath}`, { method: 'DELETE', token: journalistToken });
    check(!writerDelete.response.ok, 'Journalist cannot delete an editor media object.');
    pass('real Journalist JWT: active role, own-row RLS, server-assigned author, submit-only workflow, no approval/publish or Storage writes');
  } else {
    console.log('SKIP: Journalist Auth/RLS/workflow/Storage acceptance (no pre-existing Journalist credentials supplied; no account was created).');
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
    if (mediaDeleteObjectCreated) {
      await cleanup(`/storage/v1/object/newsroom-media/${storageDeletePath}`, { token: accessToken, method: 'DELETE' }, 'remove temporary delete-test image');
    }
    if (assistantStorageCreated && assistantToken) {
      await cleanup(`/storage/v1/object/newsroom-media/${assistantStoragePath}`, { token: assistantToken, method: 'DELETE' }, 'remove temporary Assistant test image');
    }
    if (journalistStorageCreated) {
      await cleanup(`/storage/v1/object/newsroom-media/${journalistStoragePath}`, { token: accessToken, method: 'DELETE' }, 'remove unexpected Journalist test image');
    }
    if (journalistArticleCreated) {
      await cleanup('/rest/v1/rpc/delete_editorial_article', {
        token: accessToken, method: 'POST', body: { p_article_id: journalistArticleId, p_note: 'Pembersihan automatik artikel wartawan ujian acceptance.' },
      }, 'soft-delete Journalist submission');
    }
    if (journalistDraftCreated) {
      await cleanup('/rest/v1/rpc/delete_editorial_article', {
        token: accessToken, method: 'POST', body: { p_article_id: journalistDraftId, p_note: 'Pembersihan automatik draf wartawan ujian acceptance.' },
      }, 'soft-delete Journalist draft');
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
    await cleanup('/auth/v1/logout?scope=local', { token: accessToken, method: 'POST' }, 'logout test session');
  }
  if (assistantToken) await cleanup('/auth/v1/logout?scope=local', { token: assistantToken, method: 'POST' }, 'logout Assistant acceptance session');
  if (journalistToken) await cleanup('/auth/v1/logout?scope=local', { token: journalistToken, method: 'POST' }, 'logout Journalist acceptance session');
  if (nonEditorToken) {
    await cleanup('/auth/v1/logout?scope=local', { token: nonEditorToken, method: 'POST' }, 'logout ephemeral non-editor acceptance session');
  }
  if (nonEditorUserId) {
    const deleted = await request(`/auth/v1/admin/users/${encodeURIComponent(nonEditorUserId)}`, {
      token: serviceRoleKey, method: 'DELETE', headers: { apikey: serviceRoleKey },
    }).catch(() => null);
    if (!deleted?.response.ok) {
      console.error('CLEANUP WARNING: ephemeral staging non-editor Auth identity could not be deleted; operator review required.');
      process.exitCode = 1;
    } else {
      const verifyDeleted = await request(`/auth/v1/admin/users/${encodeURIComponent(nonEditorUserId)}`, {
        token: serviceRoleKey, headers: { apikey: serviceRoleKey },
      }).catch(() => null);
      if (verifyDeleted?.response.status !== 404) {
        console.error('CLEANUP WARNING: ephemeral staging non-editor Auth deletion could not be verified; operator review required.');
        process.exitCode = 1;
      } else {
        console.log('PASS: ephemeral non-editor Auth identity deleted and absence verified.');
      }
    }
  }
  if (chiefSession?.client) await chiefSession.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
  if (secondChiefSession?.client) await secondChiefSession.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
}
