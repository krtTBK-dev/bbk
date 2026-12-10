import { randomUUID } from 'node:crypto';
import { test, expect } from './fixtures';

const productionProjectRef = 'mplzoqudbzrevhehghbc';
const productionWorkerHost = 'bbk.krtbukitkepayang.workers.dev';
const appUrlText = process.env.BBK_E2E_APP_URL ?? process.env.BBK_E2E_STAGING_URL ?? '';
const projectRef = process.env.BBK_E2E_PROJECT_REF ?? '';
const supabaseUrlText = process.env.BBK_E2E_SUPABASE_URL ?? '';
const anonKey = process.env.BBK_E2E_SUPABASE_ANON_KEY ?? '';
const email = process.env.BBK_E2E_EDITOR_EMAIL ?? '';
const password = process.env.BBK_E2E_EDITOR_PASSWORD ?? '';
const editorAccessToken = process.env.BBK_E2E_EDITOR_ACCESS_TOKEN ?? '';
const sessionBootstrapSecret = process.env.BBK_E2E_SESSION_BOOTSTRAP_SECRET ?? '';
const target = process.env.BBK_E2E_TARGET ?? '';
const localConfirmation = process.env.BBK_E2E_LOCAL_CONFIRMATION ?? '';
const stagingApproval = process.env.BBK_E2E_STAGING_MUTATION_APPROVAL ?? '';
const officialEmail = 'krtbukitkepayang@gmail.com';

let appUrl: URL | undefined;
let supabaseUrl: URL | undefined;
try {
  appUrl = new URL(appUrlText);
  supabaseUrl = new URL(supabaseUrlText);
} catch {
  appUrl = undefined;
  supabaseUrl = undefined;
}

const loopsBack = (hostname: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
const productionTargetDetected = projectRef === productionProjectRef
  || supabaseUrl?.hostname === `${productionProjectRef}.supabase.co`;
if (productionTargetDetected) {
  throw new Error('Refusing editorial E2E: production Supabase project is never an allowed target.');
}

const localAllowed = target === 'local'
  && localConfirmation === 'I_APPROVE_LOCAL_TEST_DATA_ONLY'
  && /^bbk-e2e-[a-f0-9]{8}$/.test(projectRef)
  && appUrl?.protocol === 'http:'
  && loopsBack(appUrl.hostname)
  && appUrl.port === '3100'
  && supabaseUrl?.protocol === 'http:'
  && loopsBack(supabaseUrl.hostname)
  && supabaseUrl.port === '54321'
  && anonKey.length > 0
  && email.trim().toLowerCase() === officialEmail
  && password.length >= 32;

const stagingAllowed = target === 'staging'
  && stagingApproval === 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET'
  && appUrl?.protocol === 'https:'
  && appUrl.hostname !== productionWorkerHost
  && projectRef.length > 0
  && projectRef !== productionProjectRef
  && supabaseUrl?.protocol === 'https:'
  && supabaseUrl.hostname.split('.')[0] === projectRef
  && anonKey.length > 0
  && email.trim().toLowerCase() !== officialEmail
  && editorAccessToken.length > 20
  && sessionBootstrapSecret.length >= 32;

test.skip(!(localAllowed || stagingAllowed), 'Editor acceptance requires an explicitly approved, isolated local or non-production Supabase target.');

test('Chief Editor draft, edit, publish, retract, media upload, logout and persistence acceptance', async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  console.log('E2E CHECKPOINT: test started');
  if (!appUrl || !supabaseUrl) throw new Error('E2E target URLs failed the isolated-target guard.');
  const targetAppUrl = appUrl;
  const targetSupabaseUrl = supabaseUrl;
  const siteContext = await browser.newContext({ baseURL: targetAppUrl.origin });
  const page = await siteContext.newPage();
  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  const attemptId = `${attemptId}-attempt-${testInfo.retry}`;
  const title = `BBK E2E ${attemptId}`;
  const editedTitle = `${title} dikemas kini`;
  let articleId = '';
  let articleSlug = '';
  const mediaName = `BBK E2E Media ${attemptId}`;
  const replacementMediaName = `${mediaName} replaced`;
  const categoryName = `BBK E2E Category ${attemptId}`;
  const categorySlug = `bbk-e2e-${attemptId}-category`;
  const categorySnapshot = process.env.BBK_E2E_CATEGORY_SNAPSHOT
    ? JSON.parse(process.env.BBK_E2E_CATEGORY_SNAPSHOT) as { id: string; name: string; slug: string; description: string; bureauId?: string; active: boolean; sortOrder: number }
    : null;
  const mediaPath = `e2e/fixtures/one-pixel.png`;
  let mediaStoragePath = '';
  let mediaId = '';
  let accessToken = '';
  let articleExists = false;
  let originalSiteContent: { settings: Record<string, unknown>; announcements: unknown[] } | null = null;
  let siteContentChanged = false;

  async function signIn() {
    if (target === 'staging') {
      const response = await siteContext.request.post(`${targetAppUrl.origin}/api/internal/editorial-e2e-session`, {
        headers: {
          authorization: `Bearer ${sessionBootstrapSecret}`,
          origin: targetAppUrl.origin,
          'content-type': 'application/json',
        },
        data: {},
      });
      expect(response.ok()).toBeTruthy();
      await page.goto(`${targetAppUrl.origin}/admin`);
    } else {
      await page.goto(`${targetAppUrl.origin}/login`);
      await page.getByLabel('E-mel rasmi').fill(email);
      await page.getByLabel('Kata laluan').fill(password);
      await page.getByRole('button', { name: 'Log Masuk' }).click();
    }
    await expect(page).toHaveURL(/\/admin(?:\?.*)?$/);
    await expect(page.getByText('Log masuk sebagai')).toBeVisible();
  }

  try {
    if (target === 'staging') {
      const authResponse = await fetch(`${targetSupabaseUrl}/auth/v1/user`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${editorAccessToken}` },
      });
      if (!authResponse.ok) throw new Error('Temporary Chief E2E access token could not authenticate against staging.');
      const user = await authResponse.json() as { id?: string; email?: string; email_confirmed_at?: string | null };
      if (user.email?.toLowerCase() !== email.trim().toLowerCase() || !user.email_confirmed_at) {
        throw new Error('Temporary E2E session is not the confirmed active staging Chief.');
      }
      accessToken = editorAccessToken;
    } else {
      const authResponse = await fetch(`${targetSupabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: anonKey, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!authResponse.ok) throw new Error('E2E identity could not authenticate against the selected non-production Supabase project.');
      const auth = await authResponse.json() as { access_token: string; user?: { email?: string; email_confirmed_at?: string | null } };
      if (auth.user?.email?.toLowerCase() !== email.trim().toLowerCase() || !auth.user.email_confirmed_at) {
        throw new Error('E2E account is not the confirmed Chief Editor.');
      }
      accessToken = auth.access_token;
    }

    await signIn();
    console.log('E2E CHECKPOINT: Chief session ready');

    await page.getByRole('button', { name: 'Profil & akses' }).click();
    const displayNameField = page.getByLabel('Nama paparan');
    const originalDisplayName = await displayNameField.inputValue();
    const originalEmail = await page.getByLabel('E-mel akaun (disahkan)').inputValue();
    await expect(page.getByLabel('Role editorial')).toHaveValue('Ketua Editor');
    console.log('E2E CHECKPOINT: editor profile loaded');
    const roleEscalationStatus = await page.evaluate(async () => {
      const response = await fetch('/api/editorial/profile', {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ displayName: 'Tidak digunakan', role: 'chief_editor,service_role' }),
      });
      return response.status;
    });
    expect(roleEscalationStatus).toBe(400);
    await expect(page.getByLabel('E-mel akaun (disahkan)')).toHaveValue(email);
    const testDisplayName = `Ketua Editor ${randomUUID().slice(0, 5)}`;
    await displayNameField.fill(testDisplayName);
    const profileSave = page.waitForResponse((response) => response.url().includes('/api/editorial/profile') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Simpan profil' }).click();
    const profileSaveResponse = await profileSave;
    expect(profileSaveResponse.ok()).toBeTruthy();
    const profileSaveResult = await profileSaveResponse.json() as { profile?: { displayName?: string }; code?: string };
    console.log('E2E PROFILE RESPONSE:', JSON.stringify(profileSaveResult));
    await expect(page.getByText('Profil disimpan ke Supabase Auth.')).toBeVisible();
    await expect(page.getByLabel('Nama paparan')).toHaveValue(testDisplayName);
    await displayNameField.fill(originalDisplayName);
    await page.getByRole('button', { name: 'Simpan profil' }).click();
    await expect(page.getByText('Profil disimpan ke Supabase Auth.')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Profil & akses' }).click();
    await expect(page.getByLabel('Nama paparan')).toHaveValue(originalDisplayName);
    await expect(page.getByLabel('E-mel akaun (disahkan)')).toHaveValue(originalEmail);
    await expect(page.getByLabel('Role editorial')).toHaveValue('Ketua Editor');
    console.log('E2E CHECKPOINT: profile persistence and role escalation checks passed');

    await page.getByRole('button', { name: 'Portal', exact: true }).click();
    originalSiteContent = await page.evaluate(async () => {
      const response = await fetch('/api/editorial/site-content', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Site content GET failed (${response.status}).`);
      return await response.json() as { settings: Record<string, unknown>; announcements: unknown[] };
    });
    const originalEditorName = String(originalSiteContent.settings.editorName ?? '');
    const testEditorName = `BBK E2E Editor ${randomUUID().slice(0, 8)}`;
    siteContentChanged = true;
    await page.getByLabel('Nama editor paparan').fill(testEditorName);
    const settingsSave = page.waitForResponse((response) => response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Simpan tetapan' }).click();
    expect((await settingsSave).ok()).toBeTruthy();
    await expect(page.getByText('Tetapan penerbitan disimpan dalam Supabase.')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Portal', exact: true }).click();
    await expect(page.getByLabel('Nama editor paparan')).toHaveValue(testEditorName);
    await page.getByLabel('Nama editor paparan').fill(originalEditorName);
    const restoreSettings = page.waitForResponse((response) => response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Simpan tetapan' }).click();
    expect((await restoreSettings).ok()).toBeTruthy();
    await expect(page.getByText('Tetapan penerbitan disimpan dalam Supabase.')).toBeVisible();
    console.log('E2E CHECKPOINT: portal settings save/restore passed');

    const homepageLayoutLoad = page.waitForResponse(
      (response) => response.url().includes('/api/editorial/homepage-layout') && response.request().method() === 'GET',
      { timeout: 30000 },
    );
    await page.getByRole('button', { name: 'Muka hadapan', exact: true }).click();
    const homepageLayoutResponse = await homepageLayoutLoad;
    expect(homepageLayoutResponse.ok()).toBeTruthy();
    await expect(page.getByRole('heading', { name: 'Pengurus visual muka hadapan' })).toBeVisible();
    const homepageLayoutSave = page.waitForResponse(
      (response) => response.url().includes('/api/editorial/homepage-layout') && response.request().method() === 'PUT',
      { timeout: 30000 },
    );
    await page.getByRole('button', { name: 'Simpan & terbitkan susun atur' }).click();
    const homepageLayoutSaved = await homepageLayoutSave;
    expect(homepageLayoutSaved.ok()).toBeTruthy();
    const homepageLayoutResult = await homepageLayoutSaved.json() as { code?: string; sections?: unknown[] };
    expect(homepageLayoutResult.code).toBe('SAVED');
    expect(homepageLayoutResult.sections).toHaveLength(21);
    await expect(page.getByText('Susun atur muka hadapan berjaya disimpan dan diterbitkan.')).toBeVisible();
    await page.reload();
    const homepageLayoutReload = page.waitForResponse(
      (response) => response.url().includes('/api/editorial/homepage-layout') && response.request().method() === 'GET',
      { timeout: 30000 },
    );
    await page.getByRole('button', { name: 'Muka hadapan', exact: true }).click();
    expect((await homepageLayoutReload).ok()).toBeTruthy();
    await expect(page.getByRole('heading', { name: 'Pengurus visual muka hadapan' })).toBeVisible();
    console.log('E2E CHECKPOINT: homepage visual layout load/save/reload passed');
    await page.getByRole('button', { name: 'Portal', exact: true }).click();

    const announcementText = `BBK E2E Announcement ${attemptId}`;
    await page.getByLabel('Teks pengumuman').fill(announcementText);
    const announcementCreate = page.waitForResponse((response) => response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Tambah pengumuman' }).click();
    expect((await announcementCreate).ok()).toBeTruthy();
    let announcementRow = page.locator('.admin-announcement-row').filter({ hasText: announcementText });
    await expect(announcementRow).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Portal', exact: true }).click();
    announcementRow = page.locator('.admin-announcement-row').filter({ hasText: announcementText });
    await expect(announcementRow).toBeVisible();
    const announcementHide = page.waitForResponse((response) => response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await announcementRow.getByRole('button', { name: 'Sembunyikan' }).click();
    expect((await announcementHide).ok()).toBeTruthy();
    await expect(announcementRow.getByText(/Disembunyikan/)).toBeVisible();
    const announcementShow = page.waitForResponse((response) => response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await announcementRow.getByRole('button', { name: 'Aktifkan' }).click();
    expect((await announcementShow).ok()).toBeTruthy();
    await expect(announcementRow.locator('p').filter({ hasText: 'Aktif' })).toBeVisible();
    const announcementDelete = page.waitForResponse((response) => response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await announcementRow.getByRole('button', { name: 'Padam pengumuman' }).click();
    expect((await announcementDelete).ok()).toBeTruthy();
    await expect(announcementRow).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: 'Portal', exact: true }).click();
    await expect(page.locator('.admin-announcement-row').filter({ hasText: announcementText })).toHaveCount(0);
    console.log('E2E CHECKPOINT: announcement create/hide/show/delete passed');

    if (categorySnapshot) {
      const originalRow = page.locator('.admin-announcement-row').filter({ hasText: categorySnapshot.slug });
      await expect(originalRow).toBeVisible();
      await originalRow.getByRole('button', { name: `Edit ${categorySnapshot.name}` }).click();
      const temporaryCategoryName = `E2E ${attemptId}`;
      await page.getByLabel('Nama kategori').fill(temporaryCategoryName);
      await page.getByLabel('Penerangan').fill(`Temporary acceptance edit ${attemptId}`);
      const categoryEdit = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Simpan kategori' }).click();
      expect((await categoryEdit).ok()).toBeTruthy();
      let categoryRow = page.locator('.admin-announcement-row').filter({ hasText: categorySnapshot.slug });
      await expect(categoryRow).toContainText(temporaryCategoryName);
      await page.reload();
      await page.getByRole('button', { name: 'Portal', exact: true }).click();
      categoryRow = page.locator('.admin-announcement-row').filter({ hasText: categorySnapshot.slug });
      await expect(categoryRow).toContainText(temporaryCategoryName);

      if (categorySnapshot.active) {
        const deactivate = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'DELETE');
        await categoryRow.getByRole('button', { name: `Nyahaktifkan ${temporaryCategoryName}` }).click();
        expect((await deactivate).ok()).toBeTruthy();
        await expect(categoryRow.getByText(/Tidak aktif/)).toBeVisible();
        const reactivate = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'PUT');
        await categoryRow.getByRole('button', { name: `Aktifkan ${temporaryCategoryName}` }).click();
        expect((await reactivate).ok()).toBeTruthy();
        await expect(categoryRow.getByText(/Aktif/)).toBeVisible();
      } else {
        const activate = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'PUT');
        await categoryRow.getByRole('button', { name: `Aktifkan ${temporaryCategoryName}` }).click();
        expect((await activate).ok()).toBeTruthy();
        await expect(categoryRow.getByText(/Aktif/)).toBeVisible();
        const deactivate = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'DELETE');
        await categoryRow.getByRole('button', { name: `Nyahaktifkan ${temporaryCategoryName}` }).click();
        expect((await deactivate).ok()).toBeTruthy();
        await expect(categoryRow.getByText(/Tidak aktif/)).toBeVisible();
      }

      await categoryRow.getByRole('button', { name: `Edit ${temporaryCategoryName}` }).click();
      await page.getByLabel('Nama kategori').fill(categorySnapshot.name);
      await page.getByLabel('Slug URL').fill(categorySnapshot.slug);
      await page.getByLabel('Penerangan').fill(categorySnapshot.description);
      const restoreCategory = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Simpan kategori' }).click();
      expect((await restoreCategory).ok()).toBeTruthy();
      const restoredRow = page.locator('.admin-announcement-row').filter({ hasText: categorySnapshot.slug });
      await expect(restoredRow).toContainText(categorySnapshot.name);
      await expect(restoredRow.locator('p')).toContainText(categorySnapshot.active ? 'Aktif' : 'Tidak aktif');
    } else {
      await page.getByLabel('Nama kategori').fill(categoryName);
      await page.getByLabel('Slug URL').fill(categorySlug);
      await page.getByLabel('Penerangan').fill('Kategori sementara untuk ujian editorial setempat.');
      const categorySave = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Tambah kategori' }).click();
      expect((await categorySave).ok()).toBeTruthy();
      let categoryRow = page.locator('.admin-announcement-row').filter({ hasText: categoryName });
      await expect(categoryRow).toBeVisible();
      await page.reload();
      await page.getByRole('button', { name: 'Portal', exact: true }).click();
      categoryRow = page.locator('.admin-announcement-row').filter({ hasText: categoryName });
      await expect(categoryRow).toBeVisible();
      const firstDeactivate = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'DELETE');
      await categoryRow.getByRole('button', { name: `Nyahaktifkan ${categoryName}` }).click();
      expect((await firstDeactivate).ok()).toBeTruthy();
      await expect(categoryRow.getByText(/Tidak aktif/)).toBeVisible();
      const reactivateCategory = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'PUT');
      await categoryRow.getByRole('button', { name: `Aktifkan ${categoryName}` }).click();
      expect((await reactivateCategory).ok()).toBeTruthy();
      await expect(categoryRow.getByText(/Aktif/)).toBeVisible();
      const finalDeactivate = page.waitForResponse((response) => response.url().includes('/api/editorial/categories') && response.request().method() === 'DELETE');
      await categoryRow.getByRole('button', { name: `Nyahaktifkan ${categoryName}` }).click();
      expect((await finalDeactivate).ok()).toBeTruthy();
      await expect(categoryRow.getByText(/Tidak aktif/)).toBeVisible();
    }

    console.log('E2E CHECKPOINT: category management passed');
    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    await page.getByRole('button', { name: /Artikel baharu/ }).click();
    await page.getByLabel('Tajuk', { exact: true }).fill(title);
    await page.getByLabel('Ringkasan', { exact: true }).fill('Kandungan penerimaan sementara; bukan berita rasmi.');
    await page.getByLabel('Kandungan', { exact: true }).fill('Rekod ujian penerimaan yang akan dipadam selepas ujian.');
    const saveDraft = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Simpan draf' }).click();
    const draftResponse = await saveDraft;
    expect(draftResponse.ok()).toBeTruthy();
    const draftResult = await draftResponse.json() as { article: { id: string; slug: string } };
    articleId = draftResult.article.id;
    articleSlug = draftResult.article.slug;
    articleExists = true;
    await expect(page.getByText('Draf disimpan dalam pangkalan data editorial.')).toBeVisible();
    const submitRow = page.locator('.publication-row').filter({ hasText: title });
    await submitRow.getByRole('button', { name: 'Sunting' }).click();
    const submitForReview = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Hantar untuk semakan' }).click();
    const submitted = await submitForReview;
    const submitBodyText = await submitted.text();
    console.log('E2E SUBMIT RESPONSE:', submitted.status(), submitBodyText.slice(0, 3000));
    expect(submitted.ok()).toBeTruthy();
    const submittedBody = JSON.parse(submitBodyText) as { article: { status: string } };
    expect(submittedBody.article.status).toBe('pending_review');
    await expect(page.getByText('Artikel disimpan dalam pangkalan data editorial dan dihantar ke barisan semakan.')).toBeVisible();
    console.log('E2E CHECKPOINT: article draft and submission passed');

    await page.reload();
    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('button', { name: 'Log keluar' }).click();
    await expect(page).toHaveURL(/\/login/);

    await signIn();
    await page.locator('.admin-nav').getByRole('button', { name: 'Semakan editorial' }).click();
    await page.getByRole('button', { name: /^Semua/ }).click();
    await page.getByRole('button', { name: new RegExp(title) }).click();
    await page.getByLabel('Tajuk utama').fill(editedTitle);
    await page.getByLabel('Kandungan laporan').fill('Draf diedit selepas sesi editor baharu.');
    await page.getByRole('button', { name: 'Simpan suntingan' }).click();
    await expect(page.getByText('Suntingan disimpan dan direkodkan dalam sejarah editorial.')).toBeVisible();
    const firstApproval = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.locator('.review-action-bar').getByRole('button', { name: 'Luluskan', exact: true }).click();
    expect((await firstApproval).ok()).toBeTruthy();

    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    const publicationRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await publicationRow.getByRole('button', { name: 'Terbit' }).click();
    const publishDialog = page.getByRole('dialog');
    await expect(publishDialog.getByRole('heading', { name: 'Terbitkan sekarang?' })).toBeVisible();
    const firstPublish = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await publishDialog.getByRole('button', { name: 'Terbitkan sekarang' }).click();
    expect((await firstPublish).ok()).toBeTruthy();
    await expect(page.getByText('Artikel diterbitkan dalam pangkalan data editorial.')).toBeVisible();

    const anonymous = await browser.newContext({ baseURL: targetAppUrl.origin });
    const anonymousPage = await anonymous.newPage();
    const publicEndpointProbes = await Promise.all(
      ['/api/editorial/articles', '/api/editorial/site-content', '/api/editorial/categories'].map(async (path) => {
        const response = await anonymousPage.request.get(path);
        const body = await response.json().catch(() => null);
        return { path, status: response.status(), keys: body && typeof body === 'object' ? Object.keys(body) : [], error: body?.error ?? null };
      }),
    );
    console.log('E2E ANONYMOUS ENDPOINTS:', JSON.stringify(publicEndpointProbes));
    const publicArticlesResponse = await anonymousPage.request.get('/api/editorial/articles');
    const publicArticlesPayload = await publicArticlesResponse.json().catch(() => ({})) as {
      source?: string;
      articles?: Array<{ id: string; slug: string; title: string; status: string; publishedAt?: string; body?: string; reporterName?: string }>;
    };
    const publicProbe = publicArticlesPayload.articles?.find((item) => item.slug === articleSlug);
    console.log('E2E PUBLIC PROJECTION:', JSON.stringify({
      httpStatus: publicArticlesResponse.status(),
      source: publicArticlesPayload.source ?? null,
      articleCount: publicArticlesPayload.articles?.length ?? null,
      found: Boolean(publicProbe),
      status: publicProbe?.status ?? null,
      publishedAt: publicProbe?.publishedAt ?? null,
      titleMatches: publicProbe?.title === editedTitle,
      hasPublicByline: publicArticlesPayload.articles?.some((item) => Boolean(item.reporterName?.trim())) ?? false,
      hasBody: typeof publicProbe?.body === 'string' && publicProbe.body.length > 0,
      bodyLength: typeof publicProbe?.body === 'string' ? publicProbe.body.length : null,
    }));
    expect(publicArticlesResponse.ok()).toBeTruthy();
    expect(publicProbe?.status).toBe('published');
    expect(typeof publicProbe?.body).toBe('string');
    expect(publicProbe?.body?.length ?? 0).toBeGreaterThan(0);
    expect(publicArticlesPayload.articles?.some((item) => typeof item.reporterName === 'string' && item.reporterName.trim().length > 0)).toBeTruthy();
    expect(publicProbe?.publishedAt).toBeTruthy();
    expect(new Date(publicProbe!.publishedAt!).getTime()).toBeLessThanOrEqual(Date.now());
    const pageErrors: string[] = [];
    const pageConsoleErrors: string[] = [];
    anonymousPage.on('pageerror', (error) => pageErrors.push(error.message));
    anonymousPage.on('console', (message) => {
      if (message.type() === 'error') pageConsoleErrors.push(message.text());
    });
    const pageArticleResponsePromise = anonymousPage.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/editorial/articles',
      { timeout: 30000 },
    ).catch(() => null);
    const pageContentResponsePromise = anonymousPage.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/editorial/site-content',
      { timeout: 30000 },
    ).catch(() => null);
    const pageCategoryResponsePromise = anonymousPage.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/editorial/categories',
      { timeout: 30000 },
    ).catch(() => null);
    const articlePageResponse = await anonymousPage.goto(`${targetAppUrl.origin}/berita/${articleSlug}`);
    const [pageArticleResponse, pageContentResponse, pageCategoryResponse] = await Promise.all([
      pageArticleResponsePromise, pageContentResponsePromise, pageCategoryResponsePromise,
    ]);
    const pageArticlePayload = await pageArticleResponse?.json().catch(() => null);
    const pageArticle = pageArticlePayload?.articles?.find((item: { slug?: string }) => item.slug === articleSlug);
    console.log('E2E ARTICLE PAGE:', JSON.stringify({
      httpStatus: articlePageResponse?.status() ?? null,
      apiStatus: pageArticleResponse?.status() ?? null,
      contentApiStatus: pageContentResponse?.status() ?? null,
      categoryApiStatus: pageCategoryResponse?.status() ?? null,
      apiArticleFound: Boolean(pageArticle),
      apiArticleStatus: pageArticle?.status ?? null,
      heading: await anonymousPage.locator('h1').allTextContents(),
      bodyText: (await anonymousPage.locator('body').innerText()).slice(0, 900),
      pageErrors,
      pageConsoleErrors,
    }));
    await expect(anonymousPage.getByRole('heading', { name: editedTitle })).toBeVisible({ timeout: 30000 });
    await anonymous.close();

    const placementRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    const leadToggle = placementRow.getByRole('button', { name: 'Utama' });
    const leadSave = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await leadToggle.click();
    expect((await leadSave).ok()).toBeTruthy();
    await expect(leadToggle).toHaveClass(/active/);
    const pickToggle = placementRow.getByRole('button', { name: 'Pilihan' });
    const pickSave = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await pickToggle.click();
    expect((await pickSave).ok()).toBeTruthy();
    await expect(pickToggle).toHaveClass(/active/);
    await page.reload();
    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    const persistedPlacementRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await expect(persistedPlacementRow.getByRole('button', { name: 'Utama' })).toHaveClass(/active/);
    await expect(persistedPlacementRow.getByRole('button', { name: 'Pilihan' })).toHaveClass(/active/);

    const retractRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await retractRow.getByRole('button', { name: 'Tarik balik' }).click();
    const retractDialog = page.getByRole('dialog');
    await retractDialog.getByLabel('Alasan penarikan balik (wajib)').fill('Pembersihan ujian penerimaan bukan editorial.');
    const retractResponsePromise = page.waitForResponse(
      (response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT',
      { timeout: 30000 },
    );
    await retractDialog.getByRole('button', { name: 'Tarik balik' }).click();
    const retractResponse = await retractResponsePromise;
    const retractResult = await retractResponse.json().catch(() => null);
    console.log('E2E RETRACT RESPONSE:', JSON.stringify({
      status: retractResponse.status(),
      code: retractResult?.code ?? null,
      articleStatus: retractResult?.article?.status ?? null,
    }));
    expect(retractResponse.ok()).toBeTruthy();
    expect(retractResult?.code).toBe('SAVED');
    expect(retractResult?.article?.status).toBe('retracted');
    await expect(retractDialog).toBeHidden();
    const anonymousAfterRetract = await browser.newContext({ baseURL: targetAppUrl.origin });
    const withdrawnPage = await anonymousAfterRetract.newPage();
    const withdrawnArticlesPromise = withdrawnPage.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/editorial/articles',
      { timeout: 30000 },
    );
    const withdrawnPageErrors: string[] = [];
    withdrawnPage.on('pageerror', (error) => withdrawnPageErrors.push(error.message));
    const withdrawnResponse = await withdrawnPage.goto(`${targetAppUrl.origin}/berita/${articleSlug}`);
    const withdrawnArticlesResponse = await withdrawnArticlesPromise;
    const withdrawnPayload = await withdrawnArticlesResponse.json().catch(() => null);
    const withdrawnProbe = withdrawnPayload?.articles?.find((item: { slug?: string }) => item.slug === articleSlug);
    await withdrawnPage.waitForTimeout(1000);
    console.log('E2E WITHDRAWN PAGE:', JSON.stringify({
      pageStatus: withdrawnResponse?.status() ?? null,
      articlesStatus: withdrawnArticlesResponse.status(),
      source: withdrawnPayload?.source ?? null,
      articleCount: withdrawnPayload?.articles?.length ?? null,
      targetStillPublic: Boolean(withdrawnProbe),
      targetStatus: withdrawnProbe?.status ?? null,
      headings: await withdrawnPage.locator('h1').allTextContents(),
      bodyText: (await withdrawnPage.locator('body').innerText()).slice(0, 800),
      pageErrors: withdrawnPageErrors,
    }));
    expect(withdrawnArticlesResponse.ok()).toBeTruthy();
    expect(withdrawnProbe).toBeUndefined();
    await expect(withdrawnPage.getByRole('heading', { name: 'Laporan ini belum diterbitkan.' })).toBeVisible({ timeout: 30000 });
    await anonymousAfterRetract.close();

    await page.getByRole('button', { name: 'Media', exact: true }).click();
    await page.getByRole('button', { name: 'Tambah media' }).click();
    await page.getByLabel('Nama aset').fill(mediaName);
    await page.getByLabel('Pilih fail').setInputFiles(mediaPath);
    await page.getByLabel('Kredit jurugambar / pemilik').fill('Kredit ujian dalaman');
    const mediaUpload = page.waitForResponse((response) => response.url().includes('/api/editorial/media') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Simpan aset' }).click();
    const uploadResponse = await mediaUpload;
    expect(uploadResponse.status()).toBe(201);
    const uploadResult = await uploadResponse.json() as { asset: { id: string; url: string; storagePath: string } };
    mediaId = uploadResult.asset.id;
    mediaStoragePath = uploadResult.asset.storagePath;
    const imageResponse = await page.request.get(uploadResult.asset.url);
    expect(imageResponse.ok()).toBeTruthy();
    await expect(page.getByRole('heading', { name: mediaName, exact: true })).toBeVisible();
    const mediaCard = page.locator('.media-card').filter({ has: page.getByRole('heading', { name: mediaName, exact: true }) });
    await mediaCard.getByRole('button', { name: 'Ganti fail' }).click();
    await page.getByLabel('Nama aset').fill(replacementMediaName);
    await page.getByLabel('Pilih fail gantian').setInputFiles(mediaPath);
    const replacementResponsePromise = page.waitForResponse((response) => response.url().includes('/api/editorial/media') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Ganti fail' }).last().click();
    const replacementResponse = await replacementResponsePromise;
    expect(replacementResponse.ok()).toBeTruthy();
    const replacementResult = await replacementResponse.json() as { asset: { url: string; storagePath: string } };
    expect(replacementResult.asset.url).toBe(uploadResult.asset.url);
    expect(replacementResult.asset.storagePath).toBe(mediaStoragePath);
    await expect(page.getByRole('heading', { name: replacementMediaName, exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Media', exact: true }).click();
    await expect(page.getByText(replacementMediaName)).toBeVisible();

    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    const mediaArticleRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await mediaArticleRow.getByRole('button', { name: 'Sunting' }).click();
    await page.getByLabel('Imej utama dari pustaka').selectOption({ label: `${replacementMediaName} · Kredit ujian dalaman` });
    await page.getByRole('button', { name: 'Simpan suntingan' }).click();
    await expect(page.getByText('Suntingan artikel disimpan dalam pangkalan data editorial.')).toBeVisible();

    await page.getByRole('button', { name: 'Media', exact: true }).click();
    const replacedCard = page.locator('.media-card').filter({ hasText: replacementMediaName });
    page.once('dialog', (dialog) => dialog.accept());
    const referencedDelete = page.waitForResponse((response) => response.url().includes('/api/editorial/media') && response.request().method() === 'DELETE');
    await replacedCard.getByRole('button', { name: 'Padam Storage' }).click();
    expect((await referencedDelete).status()).toBe(409);
    await expect(page.getByText(/Imej masih digunakan oleh/)).toBeVisible();

    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    const clearMediaArticle = page.locator('.publication-row').filter({ hasText: editedTitle });
    await clearMediaArticle.getByRole('button', { name: 'Sunting' }).click();
    await page.getByLabel('Imej utama dari pustaka').selectOption('');
    await page.getByRole('button', { name: 'Simpan suntingan' }).click();
    await expect(page.getByText('Suntingan artikel disimpan dalam pangkalan data editorial.')).toBeVisible();

    const returnToDraftRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await returnToDraftRow.getByRole('button', { name: 'Draf' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Simpan sebagai draf' }).click();
    await page.locator('.admin-nav').getByRole('button', { name: 'Semakan editorial' }).click();
    await page.getByRole('button', { name: /^Semua/ }).click();
    await page.getByRole('button', { name: new RegExp(editedTitle) }).click();
    const secondApproval = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.locator('.review-action-bar').getByRole('button', { name: 'Luluskan', exact: true }).click();
    expect((await secondApproval).ok()).toBeTruthy();
    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    const republishRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await republishRow.getByRole('button', { name: 'Terbit' }).click();
    const secondPublish = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('dialog').getByRole('button', { name: 'Terbitkan sekarang' }).click();
    expect((await secondPublish).ok()).toBeTruthy();
    const archiveRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await archiveRow.getByRole('button', { name: 'Arkib' }).click();
    const archiveResponse = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('dialog').getByRole('button', { name: 'Arkibkan artikel' }).click();
    expect((await archiveResponse).ok()).toBeTruthy();
    const anonymousArchiveContext = await browser.newContext({ baseURL: targetAppUrl.origin });
    const archivedPage = await anonymousArchiveContext.newPage();
    const archivedArticlesPromise = archivedPage.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/editorial/articles',
      { timeout: 30000 },
    );
    await archivedPage.goto(`${targetAppUrl.origin}/berita/${articleSlug}`);
    expect((await archivedArticlesPromise).ok()).toBeTruthy();
    await expect(archivedPage.getByRole('heading', { name: 'Laporan ini belum diterbitkan.' })).toBeVisible({ timeout: 30000 });
    await anonymousArchiveContext.close();
    page.once('dialog', (dialog) => dialog.accept('Acceptance cleanup for the non-production test run.'));
    const articleDelete = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'DELETE');
    await archiveRow.getByRole('button', { name: 'Padam' }).click();
    expect((await articleDelete).ok()).toBeTruthy();
    await expect(page.locator('.publication-row').filter({ hasText: editedTitle })).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    await expect(page.getByRole('heading', { name: editedTitle })).toHaveCount(0);

    await page.getByRole('button', { name: 'Media', exact: true }).click();
    const unreferencedCard = page.locator('.media-card').filter({ hasText: replacementMediaName });
    page.once('dialog', (dialog) => dialog.accept());
    const actualDelete = page.waitForResponse((response) => response.url().includes('/api/editorial/media') && response.request().method() === 'DELETE');
    await unreferencedCard.getByRole('button', { name: 'Padam Storage' }).click();
    const deleteResponse = await actualDelete;
    expect(deleteResponse.ok()).toBeTruthy();
    const deleteResult = await deleteResponse.json() as { ok?: boolean; storageDeleted?: boolean };
    expect(deleteResult.ok).toBeTruthy();
    expect(deleteResult.storageDeleted).toBeTruthy();

    // Public image URLs may remain available from the CDN cache after the
    // Storage object is removed. Verify the authoritative Storage listing
    // through the authenticated editor session instead of probing the cached URL.
    const storageSeparator = mediaStoragePath.lastIndexOf('/');
    const storageFolder = mediaStoragePath.slice(0, storageSeparator);
    const storageFilename = mediaStoragePath.slice(storageSeparator + 1);
    const storageListing = await page.request.post(
      `${targetSupabaseUrl.origin}/storage/v1/object/list/newsroom-media`,
      {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
        },
        data: { prefix: storageFolder, search: storageFilename, limit: 100, offset: 0 },
      },
    );
    expect(storageListing.ok(), 'Editor can verify the Storage object after deletion.').toBeTruthy();
    const remainingObjects = await storageListing.json() as Array<{ name?: string }>;
    expect(Array.isArray(remainingObjects)).toBeTruthy();
    expect(remainingObjects.some((item) => item?.name === storageFilename)).toBeFalsy();
    mediaId = '';
    mediaStoragePath = '';

    await page.reload();
    await page.getByRole('button', { name: 'Media', exact: true }).click();
    await expect(page.getByRole('heading', { name: replacementMediaName, exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Log keluar' }).click();
    await expect(page).toHaveURL(/\/login/);

    await signIn();
    await page.getByRole('button', { name: 'Media', exact: true }).click();
    await expect(page.getByText(replacementMediaName)).toHaveCount(0);
    await page.getByRole('button', { name: 'Log keluar' }).click();
    await expect(page).toHaveURL(/\/login/);
  } finally {
    if (siteContentChanged && originalSiteContent && accessToken) {
      const restored = await fetch(`${targetSupabaseUrl}/rest/v1/rpc/save_editorial_site_content`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_payload: originalSiteContent }),
      }).catch(() => null);
      if (!restored?.ok) throw new Error(`Acceptance cleanup could not restore original portal settings (${restored?.status ?? 'request failed'}).`);

      // Verify the persisted row after cleanup; do not infer restoration from RPC success.
      const verification = await fetch(`${targetSupabaseUrl}/rest/v1/editorial_site_content?select=payload&id=eq.global`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      }).catch(() => null);
      if (!verification?.ok) throw new Error(`Acceptance cleanup could not verify portal settings (${verification?.status ?? 'request failed'}).`);
      const rows = await verification.json() as Array<{ payload: unknown }>;
      expect(rows).toHaveLength(1);
      expect(rows[0].payload).toEqual(originalSiteContent);
    }
    if (mediaId && accessToken) {
      await fetch(`${targetSupabaseUrl}/rest/v1/editorial_media?id=eq.${encodeURIComponent(mediaId)}`, {
        method: 'PATCH',
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ deleted_at: new Date().toISOString() }),
      }).catch(() => undefined);
    }
    if (mediaStoragePath && accessToken) {
      await fetch(`${targetSupabaseUrl}/storage/v1/object/newsroom-media/${mediaStoragePath}`, {
        method: 'DELETE',
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
      }).catch(() => undefined);
    }
    if (articleExists && articleId && accessToken) {
      await fetch(`${targetSupabaseUrl}/rest/v1/rpc/delete_editorial_article`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_article_id: articleId, p_note: 'Pembersihan automatik rekod ujian bukan editorial.' }),
      }).catch(() => undefined);
    }
    await siteContext.close();
  }
});
