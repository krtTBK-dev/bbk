import { randomUUID } from 'node:crypto';
import { test, expect } from './fixtures';
import type { Article } from '@/lib/types';
import type { Request, Response } from '@playwright/test';

const productionProjectRef = 'mplzoqudbzrevhehghbc';
const productionWorkerHost = 'bbk.krtbukitkepayang.workers.dev';
const appUrlText = process.env.BBK_E2E_APP_URL ?? process.env.BBK_E2E_STAGING_URL ?? '';
const projectRef = process.env.BBK_E2E_PROJECT_REF ?? '';
const supabaseUrlText = process.env.BBK_E2E_SUPABASE_URL ?? '';
const anonKey = process.env.BBK_E2E_SUPABASE_ANON_KEY ?? '';
const email = (process.env.BBK_E2E_EDITOR_EMAIL ?? '').trim().toLowerCase();
const password = process.env.BBK_E2E_EDITOR_PASSWORD ?? '';
const journalistEmail = (process.env.BBK_E2E_JOURNALIST_EMAIL ?? '').trim().toLowerCase();
const journalistPassword = process.env.BBK_E2E_JOURNALIST_PASSWORD ?? '';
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
  && password.length > 0
  && journalistEmail.trim().toLowerCase() !== officialEmail
  && journalistEmail.trim().toLowerCase() !== email.trim().toLowerCase()
  && journalistPassword.length > 0;

test.skip(!(localAllowed || stagingAllowed), 'Editor acceptance requires an explicitly approved, isolated local or non-production Supabase target.');

test('Chief Editor draft, edit, publish, retract, media upload, logout and persistence acceptance', async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  if (!appUrl || !supabaseUrl) throw new Error('E2E target URLs failed the isolated-target guard.');
  const targetAppUrl = appUrl;
  const targetSupabaseUrl = supabaseUrl;
  const siteContext = await browser.newContext({ baseURL: targetAppUrl.origin });
  const page = await siteContext.newPage();
  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  const attemptId = `${runId}-attempt-${testInfo.retry}`;
  const title = `BBK E2E ${attemptId}`;
  const editedTitle = `${title} dikemas kini`;
  let articleId = '';
  let articleSlug = '';
  const mediaName = `BBK E2E Media ${runId}`;
  const replacementMediaName = `${mediaName} replaced`;
  const categoryName = `BBK E2E Category ${runId}`;
  const categorySlug = `bbk-e2e-${runId}-category`;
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
  let lastSignInDiagnostic: Record<string, unknown> = {};

  async function signIn({ captureArticles = false }: { captureArticles?: boolean } = {}): Promise<Request[]> {
    const isSignInAction = (request: Request) => {
      const requestUrl = new URL(request.url());
      return requestUrl.pathname === '/login' && request.method() === 'POST'
        && Boolean(request.headers()['next-action']);
    };
    const safeBrowserUrl = () => {
      const browserUrl = new URL(page.url());
      for (const key of browserUrl.searchParams.keys()) {
        if (/token|password|secret|code/i.test(key)) browserUrl.searchParams.set(key, '[redacted]');
      }
      return `${browserUrl.origin}${browserUrl.pathname}${browserUrl.search}`;
    };
    const serverActionRequestPromise = page.waitForRequest(isSignInAction, { timeout: 15_000 }).catch(() => null);
    const serverActionResponsePromise = page.waitForResponse((response) => isSignInAction(response.request()), { timeout: 15_000 }).catch(() => null);
    const articleRequestRecords: Array<{
      request: Request;
      sequence: number;
      browserUrlAtRequest: string;
      responseStatus: number | null;
      failure: string | null;
    }> = [];
    const articleRecordsByRequest = new Map<Request, (typeof articleRequestRecords)[number]>();
    const failedSignInRequests: string[] = [];
    let eventSequence = 0;
    let signInActionRequestSequence: number | null = null;
    let signInActionResponseSequence: number | null = null;
    let observedSignInActionResponse: Response | null = null;

    const captureRequest = (request: Request) => {
      const sequence = ++eventSequence;
      if (isSignInAction(request)) signInActionRequestSequence = sequence;
      const requestUrl = new URL(request.url());
      if (requestUrl.origin === targetAppUrl.origin && requestUrl.pathname === '/api/editorial/articles' && request.method() === 'GET') {
        const record = {
          request,
          sequence,
          browserUrlAtRequest: safeBrowserUrl(),
          responseStatus: null,
          failure: null,
        };
        articleRequestRecords.push(record);
        articleRecordsByRequest.set(request, record);
      }
    };
    const captureResponse = (response: Response) => {
      const sequence = ++eventSequence;
      if (isSignInAction(response.request())) {
        signInActionResponseSequence = sequence;
        observedSignInActionResponse = response;
      }
      const articleRecord = articleRecordsByRequest.get(response.request());
      if (articleRecord) articleRecord.responseStatus = response.status();
    };
    const captureFailedRequest = (request: Request) => {
      if (isSignInAction(request)) failedSignInRequests.push(request.failure()?.errorText ?? 'request failed without a browser error code');
      const articleRecord = articleRecordsByRequest.get(request);
      if (articleRecord) articleRecord.failure = request.failure()?.errorText ?? 'request failed without a browser error code';
    };

    // Listen before navigation so API GETs on the login page are not missed. Do not infer
    // request phase from page.url(): that URL may still be /login during an admin transition.
    page.on('request', captureRequest);
    page.on('response', captureResponse);
    page.on('requestfailed', captureFailedRequest);
    await page.goto(`${targetAppUrl.origin}/login`);
    await page.getByLabel('E-mel rasmi').fill(email);
    await page.getByLabel('Kata laluan').fill(password);
    const sessionCookieNamesBefore = (await page.context().cookies(targetAppUrl.origin))
      .filter((cookie) => cookie.name.startsWith('sb-'))
      .map((cookie) => cookie.name);

    await page.getByRole('button', { name: 'Log Masuk' }).click();
    const [serverActionRequest, waitedSignInActionResponse] = await Promise.all([
      serverActionRequestPromise,
      serverActionResponsePromise,
    ]);
    await page.waitForURL(/\/admin(?:\?.*)?$/, { timeout: 10_000 }).catch(() => undefined);
    const landedOnAdmin = /\/admin(?:\?.*)?$/i.test(new URL(page.url()).pathname);
    const editorHeadingVisible = landedOnAdmin
      ? await page.getByText('Log masuk sebagai').isVisible().catch(() => false)
      : false;
    if (captureArticles && landedOnAdmin) {
      await expect.poll(
        () => articleRequestRecords.filter((record) => signInActionResponseSequence !== null && record.sequence > signInActionResponseSequence).length,
        { timeout: 10_000 },
      ).toBeGreaterThan(0).catch(() => undefined);
    }
    page.off('request', captureRequest);
    page.off('response', captureResponse);
    page.off('requestfailed', captureFailedRequest);

    const signInActionResponse = waitedSignInActionResponse ?? observedSignInActionResponse;
    const responseHeaders = signInActionResponse ? await signInActionResponse.headers() : {};
    const redirectHeader = responseHeaders['x-action-redirect'] ?? responseHeaders.location ?? null;
    const redirectRoute = redirectHeader ? redirectHeader.split(';')[0].split('?')[0] : null;
    const finalUrl = new URL(page.url());
    const sessionCookieNames = (await page.context().cookies(targetAppUrl.origin))
      .filter((cookie) => cookie.name.startsWith('sb-'))
      .map((cookie) => cookie.name);
    const editorialArticleGets = articleRequestRecords.map((record) => ({
      phase: signInActionResponseSequence === null
        ? 'server_action_response_not_observed'
        : record.sequence < signInActionResponseSequence ? 'before_server_action_response' : 'after_server_action_response',
      browserUrlAtRequest: record.browserUrlAtRequest,
      requestSequence: record.sequence,
      responseStatus: record.responseStatus,
      failure: record.failure,
    }));
    const postLoginArticleGetCount = editorialArticleGets.filter((record) => record.phase === 'after_server_action_response').length;
    const diagnostic = {
      actionRequestSeen: Boolean(serverActionRequest || signInActionRequestSequence !== null),
      actionRequestSequence: signInActionRequestSequence,
      actionResponseStatus: signInActionResponse?.status() ?? null,
      actionResponseSequence: signInActionResponseSequence,
      actionResponseContentType: responseHeaders['content-type'] ?? null,
      actionRedirectRoute: redirectRoute,
      actionSetCookieHeaderPresent: Boolean(responseHeaders['set-cookie']),
      sessionCookieNamesBefore,
      sessionCookieNames,
      sessionCookieNamesAdded: sessionCookieNames.filter((name) => !sessionCookieNamesBefore.includes(name)),
      sessionCookiePresent: sessionCookieNames.length > 0,
      finalRoute: finalUrl.pathname,
      finalLoginError: finalUrl.pathname === '/login' ? finalUrl.searchParams.get('error') : null,
      loginMessage: await page.locator('.auth-error').innerText().catch(() => null),
      failedRequestErrors: failedSignInRequests,
      adminIdentityHeadingVisible: editorHeadingVisible,
      editorialArticleGets,
      postLoginArticleGetCount,
    };
    lastSignInDiagnostic = diagnostic;
    console.log(`E2E sign-in diagnostics (no credentials or cookie values): ${JSON.stringify(diagnostic)}`);
    if (!landedOnAdmin || !editorHeadingVisible) {
      throw new Error(`Chief Editor sign-in did not reach /admin. Safe diagnostics: ${JSON.stringify(diagnostic)}`);
    }
    return articleRequestRecords
      .filter((record) => signInActionResponseSequence !== null && record.sequence > signInActionResponseSequence)
      .map((record) => record.request);
  }

  try {
    const authResponse = await fetch(`${targetSupabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!authResponse.ok) throw new Error('E2E identity could not authenticate against the selected non-production Supabase project.');
    const auth = await authResponse.json() as { access_token: string; user?: { email?: string; email_confirmed_at?: string | null } };
    if (auth.user?.email?.toLowerCase() !== email.trim().toLowerCase() || !auth.user.email_confirmed_at) {
      throw new Error('E2E account is not the confirmed official Chief Editor.');
    }
    accessToken = auth.access_token;

    await signIn();

    await page.getByRole('button', { name: 'Profil & akses' }).click();
    const saveProfileButton = page.getByRole('button', { name: 'Simpan profil' });
    await expect(saveProfileButton).toBeEnabled();
    const displayNameField = page.getByLabel('Nama paparan');
    const originalDisplayName = await displayNameField.inputValue();
    const originalEmail = await page.getByLabel('E-mel akaun (disahkan)').inputValue();
    expect(originalEmail.trim().toLowerCase()).toBe(email);
    await expect(page.getByLabel('Role editorial')).toHaveValue('Ketua Editor');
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
    await expect(displayNameField).toHaveValue(testDisplayName);
    const profileSave = page.waitForResponse((response) => response.url().includes('/api/editorial/profile') && response.request().method() === 'PUT');
    await saveProfileButton.click();
    const profileResponse = await profileSave;
    expect(profileResponse.ok()).toBeTruthy();
    const profileResult = await profileResponse.json();
    expect(profileResult.code).toBe('SAVED');
    expect(profileResult.profile.displayName).toBe(testDisplayName);
    await expect(displayNameField).toHaveValue(testDisplayName);
    await expect(page.getByText('Profil disimpan ke Supabase Auth.')).toBeVisible();
    await displayNameField.fill(originalDisplayName);
    await page.getByRole('button', { name: 'Simpan profil' }).click();
    await expect(page.getByText('Profil disimpan ke Supabase Auth.')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Profil & akses' }).click();
    await expect(page.getByLabel('Nama paparan')).toHaveValue(originalDisplayName);
    await expect(page.getByLabel('E-mel akaun (disahkan)')).toHaveValue(originalEmail);
    await expect(page.getByLabel('Role editorial')).toHaveValue('Ketua Editor');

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

    const announcementText = `BBK E2E Announcement ${runId}`;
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

    if (categorySnapshot) {
      const originalRow = page.locator('.admin-announcement-row').filter({ hasText: categorySnapshot.slug });
      await expect(originalRow).toBeVisible();
      await originalRow.getByRole('button', { name: `Edit ${categorySnapshot.name}` }).click();
      const temporaryCategoryName = `E2E ${runId}`;
      await page.getByLabel('Nama kategori').fill(temporaryCategoryName);
      await page.getByLabel('Penerangan').fill(`Temporary acceptance edit ${runId}`);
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

    if (target === 'staging') {
      await page.getByRole('button', { name: 'Log keluar' }).click();
      await expect(page).toHaveURL(/\/login/);
      await page.getByLabel('E-mel rasmi').fill(journalistEmail);
      await page.getByLabel('Kata laluan').fill(journalistPassword);
      await page.getByRole('button', { name: 'Log Masuk' }).click();
      await expect(page).toHaveURL(/\/journalist(?:\?.*)?$/);
      await page.getByRole('button', { name: 'Artikel baharu' }).click();
      await page.getByLabel('Tajuk').fill(title);
      await page.getByLabel('Ringkasan').fill('Kandungan penerimaan sementara; bukan berita rasmi.');
      await page.getByRole('textbox', { name: 'Kandungan', exact: true }).fill('Rekod ujian acceptance staging yang akan dipadam selepas ujian.');
      const categorySelect = page.getByLabel('Kategori');
      await expect(categorySelect.locator('option')).not.toHaveCount(0);
      await expect(categorySelect).toHaveValue(/.+/);
      await expect(page.getByRole('button', { name: 'Simpan draf' })).toBeEnabled();
      const journalistDraft = page.waitForResponse((response) => response.url().includes('/api/editorial/journalist/articles') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Simpan draf' }).click();
      const draftResponse = await journalistDraft;
      expect(draftResponse.ok()).toBeTruthy();
      const draftResult = await draftResponse.json() as { article: { id: string; slug: string } };
      articleId = draftResult.article.id; articleSlug = draftResult.article.slug; articleExists = true;
      await expect(page.getByText('Draf disimpan dalam akaun anda.')).toBeVisible();
      await page.reload();
      const journalistRow = page.locator('.team-member-row').filter({ hasText: title });
      await expect(journalistRow).toBeVisible();
      await journalistRow.getByRole('button', { name: 'Sunting' }).click();
      const submitByJournalist = page.waitForResponse((response) => response.url().includes('/api/editorial/journalist/articles') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Hantar untuk semakan' }).click();
      expect((await submitByJournalist).ok()).toBeTruthy();
      await expect(page.getByText('Artikel dihantar untuk semakan editor. Anda tidak boleh menerbitkannya sendiri.')).toBeVisible();
      await page.getByRole('button', { name: 'Log keluar' }).click();
      await expect(page).toHaveURL(/\/login/);
    } else {
      await page.getByRole('button', { name: 'Artikel', exact: true }).click();
      await page.getByRole('button', { name: /Artikel baharu/ }).click();
      await page.getByLabel('Tajuk', { exact: true }).fill(title);
      await page.getByLabel('Ringkasan', { exact: true }).fill('Kandungan penerimaan sementara; bukan berita rasmi.');
      await page.getByLabel('Kandungan', { exact: true }).fill('Rekod ujian penerimaan sementara yang akan dipadam selepas ujian.');
      const saveDraft = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Simpan draf' }).click();
      const draftResponse = await saveDraft;
      expect(draftResponse.ok()).toBeTruthy();
      const draftResult = await draftResponse.json() as { article: { id: string; slug: string } };
      articleId = draftResult.article.id; articleSlug = draftResult.article.slug; articleExists = true;
      const submitRow = page.locator('.publication-row').filter({ hasText: title });
      await submitRow.getByRole('button', { name: 'Sunting' }).click();
      const submitForReview = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Hantar untuk semakan' }).click();
      const submitted = await submitForReview;
      expect(submitted.ok()).toBeTruthy();
      expect((await submitted.json()).article.status).toBe('pending_review');
      await page.reload();
      await page.getByRole('button', { name: 'Artikel', exact: true }).click();
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await page.getByRole('button', { name: 'Log keluar' }).click();
      await expect(page).toHaveURL(/\/login/);
    }

    const editorArticleRequestsAfterLogin = await signIn({ captureArticles: true });
    expect(
      editorArticleRequestsAfterLogin.length,
      `No GET /api/editorial/articles was captured after the Server Action response. Sign-in/request diagnostics: ${JSON.stringify(lastSignInDiagnostic)}`,
    ).toBeGreaterThan(0);
    const chiefEditorArticles = await editorArticleRequestsAfterLogin[0].response();
    expect(chiefEditorArticles, 'No post-login GET /api/editorial/articles response was captured.').not.toBeNull();
    expect(chiefEditorArticles!.ok()).toBeTruthy();
    const chiefEditorPayload = await chiefEditorArticles!.json() as { source: string; articles: Article[] };
    const returnedArticleIds = chiefEditorPayload.articles.map((article) => ({ id: article.id, status: article.status }));
    expect(chiefEditorPayload.source, `Post-login article response included IDs/statuses: ${JSON.stringify(returnedArticleIds)}`).toBe('supabase-editorial');
    expect(chiefEditorPayload.articles.some((article) => article.id === articleId && article.status === 'pending_review'),
      `Editorial response did not contain submitted article ${articleId}; received ${JSON.stringify(returnedArticleIds)}`,
    ).toBeTruthy();

    await page.getByRole('button', { name: 'Semakan editorial', exact: true }).click();
    await page.getByRole('button', { name: /^Semua/ }).click();
    const pendingReviewArticle = page.getByRole('button', { name: new RegExp(title) });
    await expect(pendingReviewArticle).toBeVisible();
    await pendingReviewArticle.click();
    await expect(page.locator('.review-editor-panel .status-badge')).toHaveText('Menunggu semakan');
    await expect(page.getByLabel('Tajuk utama')).toHaveValue(title);
    await page.getByLabel('Nota semakan / arahan pembetulan').fill('Sila tambah pengesahan sumber sebelum penerbitan.');
    const requestRevision = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: /Minta pembetulan/ }).click();
    expect((await requestRevision).ok()).toBeTruthy();
    await expect(page.getByText('Permintaan pembetulan dihantar kepada wartawan.')).toBeVisible();

    if (target === 'staging') {
      await page.getByRole('button', { name: 'Log keluar' }).click();
      await expect(page).toHaveURL(/\/login/);
      await page.getByLabel('E-mel rasmi').fill(journalistEmail);
      await page.getByLabel('Kata laluan').fill(journalistPassword);
      await page.getByRole('button', { name: 'Log Masuk' }).click();
      await expect(page).toHaveURL(/\/journalist(?:\?.*)?$/);
      const revisionRow = page.locator('.team-member-row').filter({ hasText: title });
      await expect(revisionRow).toContainText('revision');
      await revisionRow.getByRole('button', { name: 'Sunting' }).click();
      await page.getByLabel('Tajuk').fill(editedTitle);
      await page.getByRole('textbox', { name: 'Kandungan', exact: true }).fill('Artikel dikemas kini dengan maklumat sumber dan fakta yang disahkan.');
      const resubmission = page.waitForResponse((response) => response.url().includes('/api/editorial/journalist/articles') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Hantar untuk semakan' }).click();
      const resubmitted = await resubmission;
      expect(resubmitted.ok()).toBeTruthy();
      const resubmittedResult = await resubmitted.json() as { article?: { slug?: string } };
      if (resubmittedResult.article?.slug) articleSlug = resubmittedResult.article.slug;
      await page.getByRole('button', { name: 'Log keluar' }).click();
      await expect(page).toHaveURL(/\/login/);
    } else {
      await page.getByRole('button', { name: 'Artikel', exact: true }).click();
      const returned = page.locator('.publication-row').filter({ hasText: title });
      await returned.getByRole('button', { name: 'Sunting' }).click();
      await page.getByLabel('Tajuk', { exact: true }).fill(editedTitle);
      await page.getByRole('button', { name: 'Hantar untuk semakan' }).click();
      await expect(page.getByText('Artikel disimpan dalam pangkalan data editorial dan dihantar ke barisan semakan.')).toBeVisible();
    }

    await page.getByRole('button', { name: 'Semakan editorial', exact: true }).click();
    await page.getByRole('button', { name: /^Semua/ }).click();
    await page.getByRole('button', { name: new RegExp(editedTitle) }).click();
    await page.getByLabel('Tajuk utama').fill(editedTitle);
    await page.getByLabel('Kandungan laporan').fill('Kandungan disemak editor selepas wartawan melengkapkan pembetulan sumber.');
    await page.getByRole('button', { name: 'Simpan suntingan' }).click();
    await expect(page.getByText('Suntingan disimpan dan direkodkan dalam sejarah editorial.')).toBeVisible();
    const firstApproval = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Luluskan' }).click();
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
    await anonymousPage.goto(`${targetAppUrl.origin}/berita/${articleSlug}`);
    await expect(anonymousPage.getByRole('heading', { name: editedTitle })).toBeVisible();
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
    await retractDialog.getByRole('button', { name: 'Tarik balik' }).click();
    const anonymousAfterRetract = await browser.newContext({ baseURL: targetAppUrl.origin });
    const withdrawnPage = await anonymousAfterRetract.newPage();
    await withdrawnPage.goto(`${targetAppUrl.origin}/berita/${articleSlug}`);
    await expect(withdrawnPage.getByRole('heading', { name: 'Laporan ini belum diterbitkan.' })).toBeVisible();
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
    await expect(page.getByText(mediaName)).toBeVisible();
    const mediaCard = page.locator('.media-card').filter({ hasText: mediaName });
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
    await expect(page.getByText(replacementMediaName)).toBeVisible();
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
    await page.getByRole('button', { name: 'Semakan editorial', exact: true }).click();
    await page.getByRole('button', { name: /^Semua/ }).click();
    await page.getByRole('button', { name: new RegExp(editedTitle) }).click();
    const secondApproval = page.waitForResponse((response) => response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Luluskan' }).click();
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
    const archivedPage = await page.request.get(`${targetAppUrl.origin}/berita/${articleSlug}`);
    expect((await archivedPage.text()).includes('Laporan ini belum diterbitkan.')).toBeTruthy();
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
    expect((await actualDelete).ok()).toBeTruthy();
    expect((await page.request.get(uploadResult.asset.url)).ok()).toBeFalsy();
    mediaId = '';
    mediaStoragePath = '';

    await page.reload();
    await page.getByRole('button', { name: 'Media', exact: true }).click();
    await expect(page.getByText(replacementMediaName)).toHaveCount(0);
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
