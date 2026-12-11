import { randomUUID } from 'node:crypto';
import { test, expect } from './fixtures';
import { DEFAULT_IDENTITY, type IdentityConfig } from '../lib/site-identity';
import { createDefaultSections } from '../lib/homepage-layout';

const productionProjectRef = 'mplzoqudbzrevhehghbc';
const productionWorkerHost = 'bbk.krtbukitkepayang.workers.dev';
const appUrlText = process.env.BBK_E2E_APP_URL ?? process.env.BBK_E2E_STAGING_URL ?? '';
const projectRef = process.env.BBK_E2E_PROJECT_REF ?? '';
const supabaseUrlText = process.env.BBK_E2E_SUPABASE_URL ?? '';
const anonKey = process.env.BBK_E2E_SUPABASE_ANON_KEY ?? '';
const email = process.env.BBK_E2E_EDITOR_EMAIL ?? '';
const password = process.env.BBK_E2E_EDITOR_PASSWORD ?? '';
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
  && password.length > 0;

test.skip(!(localAllowed || stagingAllowed), 'Editor acceptance requires an explicitly approved, isolated local or non-production Supabase target.');

test('Portal berita: editor cipta berita, muat naik gambar dan terbitkan untuk pembaca', async ({ browser }) => {
  test.setTimeout(180_000);
  if (!appUrl || !supabaseUrl) throw new Error('E2E target URLs failed the isolated-target guard.');

  const targetAppUrl = appUrl;
  const targetSupabaseUrl = supabaseUrl;
  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  const title = `BBK E2E ${runId}`;
  const mediaName = `BBK E2E Media ${runId}`;
  const mediaPath = 'e2e/fixtures/one-pixel.png';
  const siteContext = await browser.newContext({ baseURL: targetAppUrl.origin });
  const page = await siteContext.newPage();

  async function signIn() {
    console.info('[bbk-e2e] Opening editor login.');
    await page.goto(`${targetAppUrl.origin}/login`);
    await page.getByLabel('E-mel rasmi').fill(email);
    await page.getByLabel('Kata laluan').fill(password);
    await page.getByRole('button', { name: 'Log Masuk' }).click();
    await expect(page).toHaveURL(/\/admin(?:\?.*)?$/);
    await expect(page.getByText('Log masuk sebagai')).toBeVisible();
    console.info('[bbk-e2e] Chief Editor session is active.');
  }

  try {
    // Editor login.
    await signIn();

    // Verify that all 13 agreed newsroom modules open under the Chief Editor session.
    const modules: Array<{ label: string; endpoint?: string }> = [
      { label: 'Newsroom Overview' },
      { label: 'Assignment Desk', endpoint: '/api/editorial/assignments' },
      { label: 'Editorial Review' },
      { label: 'Homepage Visual Manager', endpoint: '/api/editorial/homepage-layout' },
      { label: 'Header & Identiti Laman', endpoint: '/api/editorial/site-identity' },
      { label: 'Kalendar Komuniti', endpoint: '/api/editorial/calendar' },
      { label: 'Publication Manager' },
      { label: 'Media Library' },
      { label: 'Pengumuman Penting' },
      { label: 'Analytics', endpoint: '/api/analytics' },
      { label: 'Peti Mesej', endpoint: '/api/editorial/inbox' },
      { label: 'Pengurusan Pengguna', endpoint: '/api/editorial/team' },
      { label: 'Tetapan & Organisasi' },
    ];
    for (const module of modules) {
      const responsePromise = module.endpoint
        ? page.waitForResponse((response) => response.url().includes(module.endpoint!) && response.request().method() === 'GET')
        : undefined;
      console.info(`[bbk-e2e] Opening module: ${module.label}.`);
      await page.getByRole('button', { name: module.label, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: module.label, exact: true })).toBeVisible();
      if (responsePromise) {
        const response = await responsePromise;
        expect(response.ok(), `${module.label} API returned HTTP ${response.status()}`).toBeTruthy();
      }
      console.info(`[bbk-e2e] Module passed: ${module.label}.`);
    }

    // Exercise Header & Identiti Laman as a real editor action, then verify the anonymous reader view.
    const identityRead = await page.request.get(`${targetAppUrl.origin}/api/editorial/site-identity`);
    expect(identityRead.ok(), `Site identity GET returned HTTP ${identityRead.status()}`).toBeTruthy();
    const identitySnapshot = await identityRead.json() as {
      draft: IdentityConfig | null;
      published: IdentityConfig | null;
    };
    const formIdentity = identitySnapshot.draft ?? identitySnapshot.published ?? DEFAULT_IDENTITY;
    const restoreDraft = structuredClone(identitySnapshot.draft ?? formIdentity);
    const restorePublished = structuredClone(identitySnapshot.published ?? formIdentity);
    const editedIdentity = structuredClone(formIdentity);
    editedIdentity.banner.visible = true;
    editedIdentity.banner.opacity = editedIdentity.banner.opacity === 97 ? 96 : 97;

    let identityTestFailure: unknown;
    let identityRestoreFailure: string | undefined;
    const restoreIdentity = async (config: IdentityConfig, publish: boolean) => {
      try {
        return await page.evaluate(async ({ config, publish }) => {
          const response = await fetch('/api/editorial/site-identity', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ config, publish }),
          });
          const body = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, body };
        }, { config, publish });
      } catch (error) {
        return { ok: false, status: 0, body: String(error) };
      }
    };

    try {
      await page.getByRole('button', { name: 'Header & Identiti Laman', exact: true }).click();
      await expect(page.getByLabel('Kelegapan banner (%)')).toHaveValue(String(formIdentity.banner.opacity));
      await page.getByLabel('Kelegapan banner (%)').fill(String(editedIdentity.banner.opacity));
      await page.getByLabel('Paparkan banner').check();

      const identityPublish = page.waitForResponse((response) =>
        response.url().includes('/api/editorial/site-identity') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Terbitkan identiti', exact: true }).click();
      const identityPublishResponse = await identityPublish;
      const identityPublishBody = await identityPublishResponse.json().catch(() => ({})) as {
        published?: IdentityConfig;
        error?: string;
        code?: string;
      };
      expect(identityPublishResponse.ok(),
        `Identity publish returned HTTP ${identityPublishResponse.status()}: ${identityPublishBody.code ?? ''} ${identityPublishBody.error ?? ''}`,
      ).toBeTruthy();
      expect(identityPublishBody.published?.banner.opacity).toBe(editedIdentity.banner.opacity);
      await expect(page.getByText('Identiti baharu diterbitkan kepada pembaca.')).toBeVisible();
      console.info('[bbk-e2e] Editor saved and published the edited site identity.');

      const identityReader = await browser.newContext({ baseURL: targetAppUrl.origin });
      try {
        const publicIdentityResponse = await identityReader.request.get('/api/public/site-identity');
        expect(publicIdentityResponse.ok()).toBeTruthy();
        const publicIdentity = await publicIdentityResponse.json() as { config: IdentityConfig };
        expect(publicIdentity.config.banner.opacity).toBe(editedIdentity.banner.opacity);

        const identityReaderPage = await identityReader.newPage();
        await identityReaderPage.goto(targetAppUrl.origin);
        await expect(identityReaderPage.locator('.masthead-art'))
          .toHaveCSS('opacity', String(editedIdentity.banner.opacity / 100));
        console.info('[bbk-e2e] Anonymous reader received and rendered the newly published identity.');
      } finally {
        await identityReader.close();
      }
    } catch (error) {
      identityTestFailure = error;
    } finally {
      // Use a same-origin browser fetch so the mutation carries the same browser session and Origin headers as the editor UI.
      const restorePublishedResponse = await restoreIdentity(restorePublished, true);
      const restoreDraftResponse = await restoreIdentity(restoreDraft, false);
      if (!restorePublishedResponse.ok || !restoreDraftResponse.ok) {
        identityRestoreFailure = [
          `published restore HTTP ${restorePublishedResponse.status}: ${JSON.stringify(restorePublishedResponse.body)}`,
          `draft restore HTTP ${restoreDraftResponse.status}: ${JSON.stringify(restoreDraftResponse.body)}`,
        ].join('; ');
        console.error(`[bbk-e2e] Site identity restore failed: ${identityRestoreFailure}`);
      } else {
        console.info('[bbk-e2e] Original site identity draft and published state restored.');
      }
    }

    if (identityTestFailure) throw identityTestFailure;
    if (identityRestoreFailure) throw new Error(identityRestoreFailure);
    console.info('[bbk-e2e] Header & identity edit, publish and anonymous reader rendering passed.');

    // Assignment Desk: assign a real active staging journalist, then persist a status change.
    const assignmentTitle = 'BBK E2E Assignment ' + runId;
    await page.getByRole('button', { name: 'Assignment Desk', exact: true }).click();
    const reporterSelect = page.getByLabel('Wartawan bertugas');
    await expect.poll(async () => reporterSelect.locator('option:not([value=""])').count()).toBeGreaterThan(0);
    const reporterId = await reporterSelect.locator('option:not([value=""])').first().getAttribute('value');
    expect(reporterId).toBeTruthy();
    await reporterSelect.selectOption(reporterId!);
    await page.getByLabel('Tajuk tugasan').fill(assignmentTitle);
    await page.getByLabel('Lokasi liputan').fill('Taman Bukit Kepayang');
    await page.getByLabel('Tarikh liputan').fill(new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
    const assignmentCreate = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/assignments') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Agihkan tugasan', exact: true }).click();
    const assignmentResponse = await assignmentCreate;
    const assignmentBody = await assignmentResponse.json().catch(() => ({})) as { assignment?: { id?: string }; error?: string };
    expect(assignmentResponse.status(),
      'Assignment create returned HTTP ' + assignmentResponse.status() + ': ' + (assignmentBody.error ?? ''),
    ).toBe(201);
    expect(assignmentBody.assignment?.id).toBeTruthy();
    const assignmentRow = page.locator('.team-member-row').filter({ hasText: assignmentTitle });
    await expect(assignmentRow).toBeVisible();
    const assignmentStatus = assignmentRow.getByRole('combobox');
    const assignmentPatch = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/assignments') && response.request().method() === 'PATCH');
    await assignmentStatus.selectOption('completed');
    expect((await assignmentPatch).ok()).toBeTruthy();
    const assignmentsRead = await page.request.get('/api/editorial/assignments');
    expect(assignmentsRead.ok()).toBeTruthy();
    const assignmentsBody = await assignmentsRead.json() as { assignments: Array<{ title: string; status: string }> };
    expect(assignmentsBody.assignments.find((item) => item.title === assignmentTitle)?.status).toBe('completed');
    console.info('[bbk-e2e] Assignment Desk create, assign and status update passed.');

    // Community Calendar: create a draft, publish it to anonymous readers, then cancel it.
    const eventTitle = 'BBK E2E Event ' + runId;
    await page.getByRole('button', { name: 'Kalendar Komuniti', exact: true }).click();
    await page.getByLabel('Nama acara').fill(eventTitle);
    await page.getByLabel('Penerangan').fill('Acara ujian automatik staging. Tidak untuk edisi awam.');
    const eventStart = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const eventStartLocal = new Date(eventStart.getTime() - eventStart.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    await page.getByLabel('Tarikh dan masa mula').fill(eventStartLocal);
    await page.getByLabel('Lokasi').fill('Taman Bukit Kepayang');
    const eventCategory = page.getByLabel('Kategori');
    const eventCategoryValue = await eventCategory.locator('option').first().getAttribute('value');
    expect(eventCategoryValue).toBeTruthy();
    await eventCategory.selectOption(eventCategoryValue!);
    const eventCreate = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/calendar') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Simpan acara', exact: true }).click();
    const eventResponse = await eventCreate;
    const eventBody = await eventResponse.json().catch(() => ({})) as { event?: { id?: string }; error?: string };
    expect(eventResponse.status(),
      'Calendar create returned HTTP ' + eventResponse.status() + ': ' + (eventBody.error ?? ''),
    ).toBe(201);
    expect(eventBody.event?.id).toBeTruthy();
    const eventRow = page.locator('.team-member-row').filter({ hasText: eventTitle });
    await expect(eventRow).toBeVisible();
    const anonymousCalendar = await browser.newContext({ baseURL: targetAppUrl.origin });
    try {
      const publishEvent = page.waitForResponse((response) =>
        response.url().includes('/api/editorial/calendar') && response.request().method() === 'PATCH');
      await eventRow.getByRole('combobox').selectOption('published');
      expect((await publishEvent).ok()).toBeTruthy();
      const publicCalendar = await anonymousCalendar.request.get('/api/public/calendar');
      expect(publicCalendar.ok()).toBeTruthy();
      const publicCalendarBody = await publicCalendar.json() as { events: Array<{ id: string; title: string }> };
      expect(publicCalendarBody.events.some((item) => item.id === eventBody.event?.id && item.title === eventTitle)).toBe(true);

      const cancelEvent = page.waitForResponse((response) =>
        response.url().includes('/api/editorial/calendar') && response.request().method() === 'PATCH');
      await eventRow.getByRole('combobox').selectOption('cancelled');
      expect((await cancelEvent).ok()).toBeTruthy();
      const cancelledCalendar = await anonymousCalendar.request.get('/api/public/calendar');
      expect(cancelledCalendar.ok()).toBeTruthy();
      const cancelledBody = await cancelledCalendar.json() as { events: Array<{ id: string; title: string }> };
      expect(cancelledBody.events.some((item) => item.id === eventBody.event?.id)).toBe(false);
    } finally {
      await anonymousCalendar.close();
    }
    console.info('[bbk-e2e] Community Calendar create, publish, public read and cancellation passed.');

    // Homepage Visual Manager: save a draft, prove it is hidden from readers, publish, and restore.
    const layoutRead = await page.request.get('/api/editorial/homepage-layout');
    expect(layoutRead.ok()).toBeTruthy();
    const layoutSnapshot = await layoutRead.json() as {
      draft?: { sections?: Array<{ id: string; title?: string; [key: string]: unknown }> };
      published?: { sections?: Array<{ id: string; title?: string; [key: string]: unknown }> };
    };
    const originalDraftSections = Array.isArray(layoutSnapshot.draft?.sections) ? structuredClone(layoutSnapshot.draft.sections) : [];
    const originalPublishedSections = Array.isArray(layoutSnapshot.published?.sections) ? structuredClone(layoutSnapshot.published.sections) : [];
    const editorSections = originalDraftSections.length ? structuredClone(originalDraftSections) : createDefaultSections();
    const targetSection = editorSections.find((section) => section.id === 'lagi-berita');
    expect(targetSection).toBeTruthy();
    const homepageTestTitle = 'BBK E2E Homepage ' + runId;
    targetSection!.title = homepageTestTitle;
    let homepageTestFailure: unknown;
    let homepageRestoreFailure: string | undefined;
    const saveHomepageLayout = async (sections: typeof editorSections, publish: boolean) => {
      try {
        return await page.evaluate(async ({ sections, publish }) => {
          const response = await fetch('/api/editorial/homepage-layout', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ sections, publish }),
          });
          const body = await response.json().catch(() => null);
          return { ok: response.ok, status: response.status, body };
        }, { sections, publish });
      } catch (error) {
        return { ok: false, status: 0, body: String(error) };
      }
    };
    try {
      await page.getByRole('button', { name: 'Homepage Visual Manager', exact: true }).click();
      await page.getByRole('button', { name: 'Grid utama', exact: true }).click();
      const sectionCard = page.locator('article.admin-panel').filter({
        has: page.getByRole('heading', { name: 'Lagi Berita Hari Ini', exact: true }),
      }).first();
      await sectionCard.getByLabel('Tajuk paparan').fill(homepageTestTitle);

      const saveHomepageDraft = page.waitForResponse((response) =>
        response.url().includes('/api/editorial/homepage-layout') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Simpan draf', exact: true }).click();
      const homepageDraftResponse = await saveHomepageDraft;
      expect(homepageDraftResponse.ok()).toBeTruthy();
      await expect(page.getByText('Draf susun atur berjaya disimpan.')).toBeVisible();

      const draftCheck = await page.request.get('/api/editorial/homepage-layout');
      expect(draftCheck.ok()).toBeTruthy();
      const draftCheckBody = await draftCheck.json() as { draft?: { sections?: Array<{ id: string; title?: string }> }; published?: { sections?: Array<{ id: string; title?: string }> } };
      expect(draftCheckBody.draft?.sections?.find((section) => section.id === 'lagi-berita')?.title).toBe(homepageTestTitle);

      const homepageReader = await browser.newContext({ baseURL: targetAppUrl.origin });
      try {
        const beforePublish = await homepageReader.request.get('/api/public/homepage-layout');
        expect(beforePublish.ok()).toBeTruthy();
        const beforeBody = await beforePublish.json() as { layout?: { sections?: Array<{ id: string; title?: string }> } };
        expect(beforeBody.layout?.sections?.find((section) => section.id === 'lagi-berita')?.title).not.toBe(homepageTestTitle);
      } finally {
        await homepageReader.close();
      }

      const publishHomepage = page.waitForResponse((response) =>
        response.url().includes('/api/editorial/homepage-layout') && response.request().method() === 'PUT');
      await page.getByRole('button', { name: 'Terbitkan susun atur', exact: true }).click();
      const homepagePublishResponse = await publishHomepage;
      expect(homepagePublishResponse.ok()).toBeTruthy();
      await expect(page.getByText('Susun atur muka hadapan sudah diterbitkan kepada pembaca.')).toBeVisible();

      const publishedReader = await browser.newContext({ baseURL: targetAppUrl.origin });
      try {
        const publishedLayout = await publishedReader.request.get('/api/public/homepage-layout');
        expect(publishedLayout.ok()).toBeTruthy();
        const publishedLayoutBody = await publishedLayout.json() as { layout?: { sections?: Array<{ id: string; title?: string }> } };
        expect(publishedLayoutBody.layout?.sections?.find((section) => section.id === 'lagi-berita')?.title).toBe(homepageTestTitle);
        const publishedPage = await publishedReader.newPage();
        await publishedPage.goto(targetAppUrl.origin);
        await expect(publishedPage.getByText(homepageTestTitle.toUpperCase(), { exact: true })).toBeVisible();
      } finally {
        await publishedReader.close();
      }
      console.info('[bbk-e2e] Homepage Visual Manager draft, publish and anonymous reader rendering passed.');
    } catch (error) {
      homepageTestFailure = error;
    } finally {
      const restorePublished = await saveHomepageLayout(originalPublishedSections as typeof editorSections, true);
      const restoreDraft = await saveHomepageLayout(originalDraftSections as typeof editorSections, false);
      if (!restorePublished.ok || !restoreDraft.ok) {
        homepageRestoreFailure = 'published restore HTTP ' + restorePublished.status + '; draft restore HTTP ' + restoreDraft.status;
        console.error('[bbk-e2e] Homepage layout restore failed: ' + homepageRestoreFailure);
      } else {
        const verifyRestore = await page.request.get('/api/editorial/homepage-layout');
        const verifyBody = await verifyRestore.json().catch(() => ({})) as {
          draft?: { sections?: Array<{ id: string; title?: string }> };
          published?: { sections?: Array<{ id: string; title?: string }> };
        };
        const restoredDraftTitle = verifyBody.draft?.sections?.find((section) => section.id === 'lagi-berita')?.title;
        const restoredPublishedTitle = verifyBody.published?.sections?.find((section) => section.id === 'lagi-berita')?.title;
        if (!verifyRestore.ok || restoredDraftTitle !== originalDraftSections.find((section) => section.id === 'lagi-berita')?.title
            || restoredPublishedTitle !== originalPublishedSections.find((section) => section.id === 'lagi-berita')?.title) {
          homepageRestoreFailure = 'Read-back did not confirm the original homepage draft and published values.';
        }
      }
    }
    if (homepageTestFailure) throw homepageTestFailure;
    if (homepageRestoreFailure) throw new Error(homepageRestoreFailure);
    console.info('[bbk-e2e] Homepage Visual Manager original draft and published state restored.');
 


    // Upload one image to the newsroom media library.
    await page.getByRole('button', { name: 'Media Library', exact: true }).click();
    await page.getByRole('button', { name: 'Tambah media' }).click();
    await page.getByLabel('Nama aset').fill(mediaName);
    await page.getByLabel('Pilih fail').setInputFiles(mediaPath);
    await page.getByLabel('Kredit jurugambar / pemilik').fill('Kredit ujian dalaman');
    const mediaCategorySelect = page.getByLabel('Kategori / album');
    expect(await mediaCategorySelect.locator('option').count()).toBeGreaterThan(0);
    await mediaCategorySelect.selectOption({ index: 0 });
    const mediaUpload = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/media') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Simpan aset' }).click();
    const uploadResponse = await mediaUpload;
    const uploadBody = await uploadResponse.json().catch(() => ({})) as {
      asset?: { id: string; url: string; storagePath: string }; error?: string;
    };
    expect(uploadResponse.status(), 'Media upload returned HTTP ' + uploadResponse.status() + ': ' + (uploadBody.error ?? '')).toBe(201);
    const uploadResult = uploadBody as { asset: { id: string; url: string; storagePath: string } };
    expect(uploadResult.asset.id).toBeTruthy();
    expect(uploadResult.asset.storagePath).toContain('editorial/');
    expect((await page.request.get(uploadResult.asset.url)).ok()).toBeTruthy();
    await expect(page.getByText(mediaName)).toBeVisible();
    console.info('[bbk-e2e] Media upload passed.');

    // Create a news draft and attach the uploaded image before submitting it.
    await page.getByRole('button', { name: 'Publication Manager', exact: true }).click();
    await page.getByRole('button', { name: /Artikel baharu/ }).click();
    await page.getByLabel('Tajuk', { exact: true }).fill(title);
    await page.getByLabel('Ringkasan', { exact: true }).fill('Berita ujian penerbitan komuniti Berita Bukit Kepayang.');
    await page.getByLabel('Kandungan', { exact: true }).fill('Ini ialah kandungan ujian aliran penerbitan berita komuniti. Rekod ini akan dibersihkan secara automatik selepas penerimaan.');
    const saveDraft = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Simpan draf' }).click();
    const draftResponse = await saveDraft;
    expect(draftResponse.ok()).toBeTruthy();
    const draftResult = await draftResponse.json() as { article?: { slug?: string } };
    const articleSlug = draftResult.article?.slug;
    expect(articleSlug).toBeTruthy();
    await expect(page.getByText('Draf disimpan dalam pangkalan data editorial.')).toBeVisible();
    console.info('[bbk-e2e] Article draft passed.');

    const draftRow = page.locator('.publication-row').filter({ hasText: title });
    await draftRow.getByRole('button', { name: 'Sunting' }).click();
    await page.getByLabel('Imej utama dari pustaka').selectOption({
      label: `${mediaName} · Kredit ujian dalaman`,
    });
    const submitForReview = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Hantar untuk semakan' }).click();
    const submitted = await submitForReview;
    const submittedBody = await submitted.json().catch(() => ({})) as {
      code?: string; error?: string; article?: { status?: string };
    };
    expect(submitted.ok(),
      `Article submission returned HTTP ${submitted.status()}: ${submittedBody.code ?? 'NO_CODE'} ${submittedBody.error ?? ''}`,
    ).toBeTruthy();
    expect(submittedBody.article?.status).toBe('pending_review');
    await expect(page.getByText('Artikel disimpan dalam pangkalan data editorial dan dihantar ke barisan semakan.')).toBeVisible();
    console.info('[bbk-e2e] Submission to editorial review passed.');

    // Re-authenticate and approve the submitted article.
    await page.getByRole('button', { name: 'Log keluar' }).click();
    await expect(page).toHaveURL(/\/login/);
    await signIn();
    await page.getByRole('button', { name: 'Editorial Review', exact: true }).click();
    await page.getByRole('button', { name: /^Semua/ }).click();
    await page.getByRole('button', { name: new RegExp(title) }).click();
    const approval = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Luluskan', exact: true }).click();
    expect((await approval).ok()).toBeTruthy();
    console.info('[bbk-e2e] Editorial approval passed.');

    // Publish the approved news story.
    await page.getByRole('button', { name: 'Publication Manager', exact: true }).click();
    const publicationRow = page.locator('.publication-row').filter({ hasText: title });
    await publicationRow.getByRole('button', { name: 'Terbit' }).click();
    const publishDialog = page.getByRole('dialog');
    await expect(publishDialog.getByRole('heading', { name: 'Terbitkan sekarang?' })).toBeVisible();
    const publish = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT');
    await publishDialog.getByRole('button', { name: 'Terbitkan sekarang' }).click();
    expect((await publish).ok()).toBeTruthy();
    await expect(page.getByText('Artikel diterbitkan dalam pangkalan data editorial.')).toBeVisible();
    console.info('[bbk-e2e] Article publication passed.');

    // Verify the public listing, article page and uploaded hero image as an anonymous reader.
    const anonymous = await browser.newContext({ baseURL: targetAppUrl.origin });
    try {
      const anonymousPage = await anonymous.newPage();
      await anonymousPage.goto(targetAppUrl.origin);
      await expect(anonymousPage.getByRole('link', { name: title, exact: true }).first()).toBeVisible();
      await anonymousPage.goto(`${targetAppUrl.origin}/berita/${articleSlug}`);
      await expect(anonymousPage.getByRole('heading', { name: title, exact: true })).toBeVisible();
      const heroImage = anonymousPage.locator('.article-hero img');
      await expect(heroImage).toBeVisible();
      await expect(heroImage).toHaveAttribute('src', uploadResult.asset.url);
      console.info('[bbk-e2e] Anonymous public article and image read passed.');
    } finally {
      await anonymous.close();
    }

    console.info('[bbk-core-acceptance] PASS: editor login, media upload, draft, review, approval, publication and public article read.');
  } finally {
    // The staging runner performs verified cleanup by this run ID (articles,
    // categories, media, profile and site content) after Playwright exits.
    await siteContext.close();
  }
});
test('Public portal presents Buletin Bukit Kepayang and preserves BBK media identity', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);

  await expect(page).toHaveTitle('Buletin Bukit Kepayang');
  await expect(page.locator('.masthead .wordmark-title')).toHaveText('BULETIN BUKIT KEPAYANG');
  await expect(page.locator('.footer-wordmark')).toContainText('BULETIN');
  await expect(page.locator('.footer-bottom')).toContainText('© ' + new Date().getFullYear() + ' Buletin Bukit Kepayang');

  await expect(page.locator('.footer-brandmark-text strong')).toHaveText('BBK');
  await expect(page.locator('.footer-brandmark-text small')).toHaveText('Media Rasmi KRT Taman Bukit Kepayang');
  await expect(page.locator('.footer-bottom')).toContainText('BBK — Media Rasmi KRT Taman Bukit Kepayang');
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'Buletin Bukit Kepayang');

  const manifestResponse = await page.request.get('/brand/site.webmanifest');
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe('Buletin Bukit Kepayang');

  await page.goto('/tentang-kami');
  await expect(page.locator('.about-hero')).toContainText('Buletin Bukit Kepayang');
  await expect(page.locator('.about-hero')).toContainText('BBK — Media Rasmi KRT Taman Bukit Kepayang');
  await expect(page.locator('.brand-masthead-plate')).toContainText('BULETIN');
  await expect(page.locator('.brand-card-organisation')).toContainText('BBK — Media Rasmi KRT Taman Bukit Kepayang');
});

test('Editorial settings, categories, profile, announcements and inbox persist end-to-end', async ({ browser }) => {
  test.setTimeout(180_000);
  if (!appUrl || !supabaseUrl) throw new Error('E2E target URLs failed the isolated-target guard.');

  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  const categorySnapshot = JSON.parse(process.env.BBK_E2E_CATEGORY_SNAPSHOT ?? 'null') as {
    id: string; name: string; slug: string; description: string; bureauId?: string; active: boolean; sortOrder: number;
  } | null;
  if (!categorySnapshot) throw new Error('The staging category recovery snapshot is missing.');

  const context = await browser.newContext({ baseURL: appUrl.origin });
  const page = await context.newPage();
  const complaintContext = await browser.newContext({ baseURL: appUrl.origin });

  async function signIn() {
    await page.goto('/login');
    await page.getByLabel('E-mel rasmi').fill(email);
    await page.getByLabel('Kata laluan').fill(password);
    await page.getByRole('button', { name: 'Log Masuk' }).click();
    await expect(page).toHaveURL(/\\/admin(?:\\?.*)?$/);
    await expect(page.getByText('Log masuk sebagai')).toBeVisible();
  }

  try {
    await signIn();

    // Settings & Organisation: edit an existing category and read it back from PostgreSQL.
    await page.getByRole('button', { name: 'Tetapan & Organisasi', exact: true }).click();
    const categoryRow = page.locator('.admin-announcement-row').filter({ hasText: `/${categorySnapshot.slug}` }).first();
    await expect(categoryRow).toBeVisible();
    await categoryRow.getByRole('button', { name: `Edit ${categorySnapshot.name}` }).click();
    const editedCategoryDescription = `Ujian simpan kategori BBK ${runId}`;
    await page.getByLabel('Penerangan', { exact: true }).fill(editedCategoryDescription);
    const saveCategory = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/categories') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Simpan kategori', exact: true }).click();
    const categoryResponse = await saveCategory;
    const categoryBody = await categoryResponse.json().catch(() => ({})) as { code?: string; error?: string };
    expect(categoryResponse.ok(), 'Category save returned HTTP ' + categoryResponse.status() + ': ' + (categoryBody.error ?? '')).toBeTruthy();
    expect(categoryBody.code).toBe('SAVED');
    const categoriesRead = await page.request.get('/api/editorial/categories');
    expect(categoriesRead.ok()).toBeTruthy();
    const categoriesBody = await categoriesRead.json() as { categories: Array<{ id: string; description: string }> };
    expect(categoriesBody.categories.find((item) => item.id === categorySnapshot.id)?.description).toBe(editedCategoryDescription);
    console.info('[bbk-e2e] Category Manager edit and database read-back passed.');

    // Publication settings: persist the site-level editor display name.
    const siteEditorName = `BBK E2E Site Editor ${runId}`;
    await page.getByLabel('Nama editor paparan', { exact: true }).fill(siteEditorName);
    const saveSettings = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Simpan tetapan', exact: true }).click();
    const settingsResponse = await saveSettings;
    const settingsBody = await settingsResponse.json().catch(() => ({})) as { settings?: { editorName?: string }; error?: string };
    expect(settingsResponse.ok(), 'Settings save returned HTTP ' + settingsResponse.status() + ': ' + (settingsBody.error ?? '')).toBeTruthy();
    const settingsRead = await page.request.get('/api/editorial/site-content');
    expect(settingsRead.ok()).toBeTruthy();
    const settingsReadBody = await settingsRead.json() as { settings: { editorName: string } };
    expect(settingsReadBody.settings.editorName).toBe(siteEditorName);
    console.info('[bbk-e2e] Publication settings save and read-back passed.');

    // Editorial profile: update Auth user metadata and verify the server's profile projection.
    const profileDisplayName = `BBK E2E Profile ${runId}`;
    await page.getByLabel('Nama paparan', { exact: true }).fill(profileDisplayName);
    const saveProfile = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/profile') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
    const profileResponse = await saveProfile;
    const profileBody = await profileResponse.json().catch(() => ({})) as { code?: string; profile?: { displayName?: string }; error?: string };
    expect(profileResponse.ok(), 'Profile save returned HTTP ' + profileResponse.status() + ': ' + (profileBody.error ?? '')).toBeTruthy();
    expect(profileBody.code).toBe('SAVED');
    const profileRead = await page.request.get('/api/editorial/profile');
    expect(profileRead.ok()).toBeTruthy();
    const profileReadBody = await profileRead.json() as { profile: { displayName: string } };
    expect(profileReadBody.profile.displayName).toBe(profileDisplayName);
    console.info('[bbk-e2e] Editorial profile update and Auth read-back passed.');

    // Important announcement: add, show to an anonymous reader, then hide from public readers.
    const announcementText = `BBK E2E Announcement ${runId}`;
    await page.getByRole('button', { name: 'Pengumuman Penting', exact: true }).click();
    await page.getByLabel('Teks pengumuman', { exact: true }).fill(announcementText);
    await page.getByLabel('Keutamaan', { exact: true }).selectOption('important');
    const saveAnnouncement = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Tambah pengumuman', exact: true }).click();
    const announcementResponse = await saveAnnouncement;
    const announcementBody = await announcementResponse.json().catch(() => ({})) as {
      announcements?: Array<{ text: string; active: boolean }>; error?: string;
    };
    expect(announcementResponse.ok(), 'Announcement save returned HTTP ' + announcementResponse.status() + ': ' + (announcementBody.error ?? '')).toBeTruthy();
    const announcementRow = page.locator('.admin-announcement-row').filter({ hasText: announcementText });
    await expect(announcementRow).toBeVisible();

    const readerPage = await complaintContext.newPage();
    await readerPage.goto('/');
    await expect(readerPage.locator('.breaking-bar')).toContainText(announcementText);
    const publicSiteContent = await complaintContext.request.get('/api/editorial/site-content');
    expect(publicSiteContent.ok()).toBeTruthy();
    const publicSiteContentBody = await publicSiteContent.json() as { announcements: Array<{ text: string; active: boolean }> };
    expect(publicSiteContentBody.announcements.find((item) => item.text === announcementText)?.active).toBe(true);

    const hideAnnouncement = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT');
    await announcementRow.getByRole('button', { name: 'Sembunyikan', exact: true }).click();
    const hideResponse = await hideAnnouncement;
    expect(hideResponse.ok()).toBeTruthy();
    await readerPage.reload();
    await expect(readerPage.getByText(announcementText, { exact: true })).toHaveCount(0);
    const hiddenContent = await complaintContext.request.get('/api/editorial/site-content');
    expect(hiddenContent.ok()).toBeTruthy();
    const hiddenContentBody = await hiddenContent.json() as { announcements: Array<{ text: string; active: boolean }> };
    expect(hiddenContentBody.announcements.find((item) => item.text === announcementText)?.active).toBe(false);
    console.info('[bbk-e2e] Announcement create, public display, hide and public read-back passed.');

    // Public complaint: submit through the actual reader form, then process it in the newsroom Inbox.
    const inboxSubject = `BBK E2E Inbox ${runId}`;
    await readerPage.goto('/aduan');
    await readerPage.getByLabel('Nama / inisial', { exact: true }).fill(`BBK E2E Reader ${runId}`);
    await readerPage.getByLabel('E-mel / nombor hubungan', { exact: true }).fill(`bbk-e2e-${runId}@example.invalid`);
    await readerPage.getByLabel('Isu ringkas', { exact: true }).fill(inboxSubject);
    await readerPage.getByLabel('Butiran', { exact: true }).fill(`Aduan ujian automatik staging ${runId}. Tiada tindakan dunia sebenar diminta.`);
    const publicMessage = readerPage.waitForResponse((response) =>
      response.url().includes('/api/public/messages') && response.request().method() === 'POST');
    await readerPage.getByRole('button', { name: 'Hantar kepada editor', exact: true }).click();
    const messageResponse = await publicMessage;
    const messageBody = await messageResponse.json().catch(() => ({})) as {
      code?: string; referenceNumber?: string; accessCode?: string; error?: string;
    };
    expect(messageResponse.status(), 'Public message returned HTTP ' + messageResponse.status() + ': ' + (messageBody.error ?? '')).toBe(201);
    expect(messageBody.code).toBe('SAVED');
    expect(messageBody.referenceNumber).toBeTruthy();
    expect(messageBody.accessCode).toBeTruthy();
    await expect(readerPage.getByRole('heading', { name: 'Mesej berjaya diterima' })).toBeVisible();

    const inboxLoad = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/inbox') && response.request().method() === 'GET');
    await page.getByRole('button', { name: 'Peti Mesej', exact: true }).click();
    expect((await inboxLoad).ok()).toBeTruthy();
    const inboxRow = page.locator('.review-queue-item').filter({ hasText: inboxSubject });
    await expect(inboxRow).toBeVisible();
    await inboxRow.click();
    const inboxNote = `Nota dalaman E2E ${runId}`;
    await page.getByLabel('Status', { exact: true }).selectOption('reviewing');
    await page.getByLabel('Tindakan', { exact: true }).selectOption('internal_note');
    await page.getByLabel('Catatan / balasan', { exact: true }).fill(inboxNote);
    const saveInboxAction = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/inbox') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Simpan tindakan', exact: true }).click();
    const inboxActionResponse = await saveInboxAction;
    const inboxActionBody = await inboxActionResponse.json().catch(() => ({})) as { code?: string; error?: string };
    expect(inboxActionResponse.ok(), 'Inbox action returned HTTP ' + inboxActionResponse.status() + ': ' + (inboxActionBody.error ?? '')).toBeTruthy();
    expect(inboxActionBody.code).toBe('SAVED');
    const inboxRead = await page.request.get('/api/editorial/inbox');
    expect(inboxRead.ok()).toBeTruthy();
    const inboxReadBody = await inboxRead.json() as {
      messages: Array<{ id: string; subject: string; status: string }>;
      communications: Array<{ complaint_id: string; event_type: string; body: string }>;
    };
    const savedMessage = inboxReadBody.messages.find((item) => item.subject === `[Aduan kejiranan] ${inboxSubject}`);
    expect(savedMessage?.status).toBe('reviewing');
    expect(inboxReadBody.communications.some((item) =>
      item.complaint_id === savedMessage?.id && item.event_type === 'internal_note' && item.body === inboxNote,
    )).toBe(true);
    console.info('[bbk-e2e] Public complaint submission, Inbox processing and internal note read-back passed.');

    // User management: confirm the real staging role list and available controls.
    const teamResponse = await page.request.get('/api/editorial/team');
    expect(teamResponse.ok()).toBeTruthy();
    const teamBody = await teamResponse.json() as {
      roles: Array<{ user_id: string; role: string; status: string }>;
      profiles: Array<{ user_id: string; full_name: string }>;
    };
    expect(teamBody.roles.some((item) => item.role === 'chief_editor' && item.status === 'active')).toBe(true);
    expect(teamBody.roles.some((item) => item.role === 'assistant_chief_editor' && item.status === 'active')).toBe(true);
    const activeJournalist = teamBody.roles.find((item) => item.role === 'journalist' && item.status === 'active');
    expect(activeJournalist).toBeTruthy();
    await page.getByRole('button', { name: 'Pengurusan Pengguna', exact: true }).click();
    const journalistName = teamBody.profiles.find((item) => item.user_id === activeJournalist?.user_id)?.full_name;
    expect(journalistName).toBeTruthy();
    const journalistRow = page.locator('.team-member-row').filter({ hasText: journalistName! });
    await expect(journalistRow).toBeVisible();
    await expect(journalistRow.getByRole('button', { name: 'Gantung', exact: true })).toBeVisible();
    console.info('[bbk-e2e] User Management role list and journalist controls passed.');

    // Analytics: confirm the live endpoint and module render under the Chief Editor session.
    const analyticsResponse = await page.request.get('/api/analytics');
    expect(analyticsResponse.ok()).toBeTruthy();
    await page.getByRole('button', { name: 'Analytics', exact: true }).click();
    await expect(page.locator('.admin-module-stack')).toBeVisible();
    console.info('[bbk-e2e] Analytics endpoint and dashboard render passed.');
  } finally {
    await complaintContext.close();
    await context.close();
  }
});
