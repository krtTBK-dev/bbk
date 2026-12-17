import { createHmac, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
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

let stagingE2eTotpSecret = '';

function loadStagingE2eTotpSecret(): string {
  if (stagingE2eTotpSecret) return stagingE2eTotpSecret;
  const secretFile = process.env.BBK_E2E_TOTP_SECRET_FILE;
  if (secretFile && existsSync(secretFile)) {
    stagingE2eTotpSecret = readFileSync(secretFile, 'utf8').trim();
  }
  return stagingE2eTotpSecret;
}

function totpCode(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const normalized = secret.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const character of normalized) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) throw new Error('The staging MFA secret is not valid Base32.');
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >> bits) & 0xff);
    }
  }
  const key = Buffer.from(bytes);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

async function signInWithMfa(page: Page, userEmail: string, userPassword: string) {
  await page.goto('/login');
  await page.getByLabel('E-mel rasmi').fill(userEmail);
  await page.getByLabel('Kata laluan').fill(userPassword);
  await page.getByRole('button', { name: 'Log Masuk' }).click();

  await expect(page).toHaveURL(
    /\/(?:admin(?:\?.*)?|mfa\/(?:setup|verify)(?:\?.*)?)$/,
    { timeout: 15_000 },
  );
  const pathname = new URL(page.url()).pathname;

  if (pathname === '/mfa/setup') {
    await expect(page.locator('.mfa-secret code')).toBeVisible({ timeout: 15_000 });
    stagingE2eTotpSecret = (await page.locator('.mfa-secret code').innerText()).trim();
    if (!stagingE2eTotpSecret) throw new Error('BBK MFA setup did not provide a TOTP secret to the staging test.');
    const secretFile = process.env.BBK_E2E_TOTP_SECRET_FILE;
    if (secretFile) writeFileSync(secretFile, stagingE2eTotpSecret + '\n', { encoding: 'utf8', mode: 0o600 });
  } else if (pathname === '/mfa/verify' && !loadStagingE2eTotpSecret()) {
    throw new Error('A pre-existing MFA factor was found without this run\'s TOTP secret; refusing to bypass MFA.');
  }

  if (pathname === '/mfa/setup' || pathname === '/mfa/verify') {
    await expect(page.getByLabel('Kod pengesah')).toBeVisible({ timeout: 15_000 });
    await page.getByLabel('Kod pengesah').fill(totpCode(stagingE2eTotpSecret));
    await page.getByRole('button', {
      name: pathname === '/mfa/setup' ? 'Aktifkan & teruskan' : 'Sahkan & teruskan',
      exact: true,
    }).click();
  }

  await expect(page).toHaveURL(/\/admin(?:\?.*)?$/, { timeout: 20_000 });
  await expect(page.getByText('Log masuk sebagai')).toBeVisible();
}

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
    await signInWithMfa(page, email, password);
    console.info('[bbk-e2e] Chief Editor session is active with MFA.');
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
    await expect(page.locator('.admin-modal-layer')).toHaveCount(0, { timeout: 15_000 });
    const publicationsNavigation = page.locator('.admin-nav').getByRole('button', { name: 'Publication Manager', exact: true });
    await expect(publicationsNavigation).toBeVisible({ timeout: 15_000 });
    await expect(publicationsNavigation).toBeEnabled();
    await publicationsNavigation.click({ timeout: 15_000 });
    await expect(page.locator('.publications-page')).toBeVisible({ timeout: 15_000 });
    console.info('[bbk-e2e] Publication Manager opened after Media Library.');

    const newArticleButton = page.locator('.publications-page').getByRole('button', { name: /Artikel baharu/ });
    await expect(newArticleButton).toBeVisible({ timeout: 15_000 });
    await newArticleButton.click({ timeout: 15_000 });
    await expect(page.locator('.article-editor-form')).toBeVisible({ timeout: 15_000 });
    console.info('[bbk-e2e] New article editor opened.');

    const articleEditor = page.locator('.article-editor-form');
    await expect(page.getByLabel('Tajuk artikel', { exact: true })).toBeVisible();
    await page.getByLabel('Tajuk artikel', { exact: true }).fill(title);
    await page.getByLabel('Ringkasan', { exact: true }).fill('Berita ujian penerbitan komuniti Berita Bukit Kepayang.');
    await page.getByLabel('Kandungan artikel', { exact: true }).fill('Ini ialah kandungan ujian aliran penerbitan berita komuniti. Rekod ini akan dibersihkan secara automatik selepas penerimaan.');
    console.info('[bbk-e2e] Article title and body completed; saving draft.');
    const saveDraft = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT',
      { timeout: 20_000 });
    await articleEditor.getByRole('button', { name: 'Simpan draf', exact: true }).click();
    const draftResponse = await saveDraft;
    expect(draftResponse.ok()).toBeTruthy();
    const draftResult = await draftResponse.json() as { article?: { slug?: string } };
    const articleSlug = draftResult.article?.slug;
    expect(articleSlug).toBeTruthy();
    await expect(page.getByText('Draf disimpan dalam pangkalan data editorial.')).toBeVisible();
    console.info('[bbk-e2e] Article draft passed.');

    const draftRow = page.locator('.publication-row').filter({ hasText: title });
    await expect(draftRow).toBeVisible({ timeout: 15_000 });
    const editDraftButton = draftRow.getByRole('button', { name: 'Sunting' });
    await expect(editDraftButton).toBeVisible({ timeout: 15_000 });
    await editDraftButton.click({ timeout: 15_000 });
    console.info('[bbk-e2e] Saved draft reopened for hero image selection.');
    // The media-library select is inside a collapsed <details> element and has no label.
    const imageLibrary = page.locator('.article-image-library');
    await expect(imageLibrary).toBeVisible({ timeout: 15_000 });
    await imageLibrary.locator('summary').click();
    const imageLibrarySelect = imageLibrary.locator('select');
    await expect(imageLibrarySelect).toBeVisible({ timeout: 15_000 });
    await imageLibrarySelect.selectOption({
      label: `${mediaName} · Kredit ujian dalaman`,
    }, { timeout: 15_000 });
    console.info('[bbk-e2e] Uploaded media selected as the article hero image.');
    const submitForReview = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/articles') && response.request().method() === 'PUT',
      { timeout: 20_000 });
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

  await expect(page).toHaveTitle(/^Buletin Bukit Kepayang(?:\s*\|.*)?$/);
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


test('Category Manager saves an edit to PostgreSQL and can read it back', async ({ browser }) => {
  test.setTimeout(60_000);
  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  const snapshot = JSON.parse(process.env.BBK_E2E_CATEGORY_SNAPSHOT ?? 'null') as {
    id: string; name: string; slug: string; description: string;
  } | null;
  if (!appUrl || !snapshot) throw new Error('Staging category snapshot is missing.');
  const context = await browser.newContext({ baseURL: appUrl.origin });
  const page = await context.newPage();
  try {
    console.info('[bbk-modules] Category: start login');
    await signInWithMfa(page, email, password);
    console.info('[bbk-modules] Category: login complete; open settings');
    await page.getByRole('button', { name: 'Tetapan & Organisasi', exact: true }).click();
    const row = page.locator('.admin-announcement-row').filter({ hasText: `/${snapshot.slug}` }).first();
    await expect(row).toBeVisible({ timeout: 12_000 });
    console.info('[bbk-modules] Category: target row visible; open edit');
    await row.getByRole('button', { name: `Edit ${snapshot.name}` }).click();
    const description = `Ujian simpan kategori BBK ${runId}`;
    const descriptionField = page.locator('#bbk-category-description');
    const categoryForm = page.locator('form.settings-page').filter({ has: descriptionField });
    await expect(descriptionField).toBeVisible({ timeout: 10_000 });
    // Refill every required field so native HTML validation cannot silently block submit.
    await page.getByLabel('Nama kategori', { exact: true }).fill(snapshot.name);
    await page.getByLabel('Slug URL', { exact: true }).fill(snapshot.slug);
    await descriptionField.fill(description);
    const validity = await categoryForm.evaluate((form) => ({
      valid: (form as HTMLFormElement).checkValidity(),
      invalid: Array.from(form.querySelectorAll('input,select,textarea'))
        .filter((field) => !(field as HTMLInputElement).checkValidity())
        .map((field) => ({
          id: field.id,
          message: (field as HTMLInputElement).validationMessage,
        })),
    }));
    expect(validity.valid, `Category form is invalid: ${JSON.stringify(validity.invalid)}`).toBeTruthy();
    console.info('[bbk-modules] Category: required fields valid; submitting update');
    const save = page.waitForResponse(response =>
      response.url().includes('/api/editorial/categories') && response.request().method() === 'PUT',
      { timeout: 20_000 });
    await categoryForm.getByRole('button', { name: 'Simpan kategori', exact: true }).click();
    const response = await save;
    const body = await response.json().catch(() => ({})) as { code?: string; error?: string };
    expect(response.ok(), `Category save HTTP ${response.status()}: ${body.error ?? ''}`).toBeTruthy();
    expect(body.code).toBe('SAVED');
    const readback = await page.request.get('/api/editorial/categories');
    expect(readback.ok()).toBeTruthy();
    const data = await readback.json() as { categories: Array<{ id: string; description: string }> };
    expect(data.categories.find(item => item.id === snapshot.id)?.description).toBe(description);
    console.info('[bbk-modules] Category: database save and read-back passed');
  } finally {
    await context.close().catch(() => undefined);
  }
});

test('Publication settings save and read back from Supabase', async ({ browser }) => {
  test.setTimeout(60_000);
  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  if (!appUrl) throw new Error('Staging app URL is missing.');
  const context = await browser.newContext({ baseURL: appUrl.origin });
  const page = await context.newPage();
  try {
    console.info('[bbk-modules] Settings: start login');
    await signInWithMfa(page, email, password);
    await page.getByRole('button', { name: 'Tetapan & Organisasi', exact: true }).click();
    const name = `BBK E2E Site Editor ${runId}`;
    await page.getByLabel('Nama editor paparan', { exact: true }).fill(name);
    const save = page.waitForResponse(response =>
      response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT',
      { timeout: 15_000 });
    await page.getByRole('button', { name: 'Simpan tetapan', exact: true }).click();
    const response = await save;
    const body = await response.json().catch(() => ({})) as { code?: string; error?: string };
    expect(response.ok(), `Settings save HTTP ${response.status()}: ${body.error ?? ''}`).toBeTruthy();
    const readback = await page.request.get('/api/editorial/site-content');
    expect(readback.ok()).toBeTruthy();
    const data = await readback.json() as { settings: { editorName: string } };
    expect(data.settings.editorName).toBe(name);
    console.info('[bbk-modules] Settings: database save and read-back passed');
  } finally {
    await context.close().catch(() => undefined);
  }
});

test('Editorial profile updates the authenticated Supabase Auth profile', async ({ browser }) => {
  test.setTimeout(60_000);
  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  if (!appUrl) throw new Error('Staging app URL is missing.');
  const context = await browser.newContext({ baseURL: appUrl.origin });
  const page = await context.newPage();
  try {
    console.info('[bbk-modules] Profile: start login');
    await signInWithMfa(page, email, password);
    await page.getByRole('button', { name: 'Tetapan & Organisasi', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Profil editorial', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Simpan profil', exact: true })).toBeEnabled({ timeout: 15_000 });
    const name = `BBK E2E Profile ${runId}`;
    await page.getByLabel('Nama paparan', { exact: true }).fill(name);
    const save = page.waitForResponse(response =>
      response.url().includes('/api/editorial/profile') && response.request().method() === 'PUT',
      { timeout: 15_000 });
    await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
    const response = await save;
    const body = await response.json().catch(() => ({})) as { code?: string; profile?: { displayName: string }; error?: string };
    expect(response.ok(), `Profile save HTTP ${response.status()}: ${body.error ?? ''}`).toBeTruthy();
    expect(body.code).toBe('SAVED');
    expect(body.profile?.displayName).toBe(name);
    await expect.poll(async () => {
      const readback = await page.request.get('/api/editorial/profile');
      if (!readback.ok()) return `HTTP ${readback.status()}`;
      const data = await readback.json() as { profile?: { displayName?: string } };
      return data.profile?.displayName ?? null;
    }, { timeout: 15_000, intervals: [250, 500, 1000] }).toBe(name);
    console.info('[bbk-modules] Profile: Auth save and read-back passed');
  } finally {
    await context.close().catch(() => undefined);
  }
});

test('Important announcements publish to anonymous readers and can be hidden', async ({ browser }) => {
  test.setTimeout(60_000);
  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  if (!appUrl) throw new Error('Staging app URL is missing.');
  const editorContext = await browser.newContext({ baseURL: appUrl.origin });
  const readerContext = await browser.newContext({ baseURL: appUrl.origin });
  const editor = await editorContext.newPage();
  const reader = await readerContext.newPage();
  try {
    console.info('[bbk-modules] Announcements: start editor login');
    await signInWithMfa(editor, email, password);
    await editor.getByRole('button', { name: 'Pengumuman Penting', exact: true }).click();
    const announcement = `BBK E2E Announcement ${runId}`;
    await editor.getByLabel('Teks pengumuman', { exact: true }).fill(announcement);
    const priorityField = editor.locator('#bbk-announcement-priority');
    await expect(priorityField).toBeVisible({ timeout: 10_000 });
    await priorityField.selectOption('important');
    const save = editor.waitForResponse(response =>
      response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT',
      { timeout: 15_000 });
    await editor.getByRole('button', { name: 'Tambah pengumuman', exact: true }).click();
    const response = await save;
    const body = await response.json().catch(() => ({})) as { code?: string; error?: string };
    expect(response.ok(), `Announcement save HTTP ${response.status()}: ${body.error ?? ''}`).toBeTruthy();
    const row = editor.locator('.admin-announcement-row').filter({ hasText: announcement });
    await expect(row).toBeVisible();

    await reader.goto('/');
    await expect(reader.locator('.breaking-bar')).toContainText(announcement);
    const publicRead = await reader.request.get('/api/editorial/site-content');
    expect(publicRead.ok()).toBeTruthy();
    const publicBody = await publicRead.json() as { announcements: Array<{ text: string; active: boolean }> };
    expect(publicBody.announcements.find(item => item.text === announcement)?.active).toBe(true);

    const hide = editor.waitForResponse(response =>
      response.url().includes('/api/editorial/site-content') && response.request().method() === 'PUT',
      { timeout: 15_000 });
    await row.getByRole('button', { name: 'Sembunyikan', exact: true }).click();
    expect((await hide).ok()).toBeTruthy();
    await reader.reload();
    // The public ticker is omitted entirely when no active announcement remains.
    const hiddenTicker = reader.locator('.breaking-bar');
    if (await hiddenTicker.count()) {
      await expect(hiddenTicker).not.toContainText(announcement);
    }
    const editorHidden = await editor.request.get('/api/editorial/site-content');
    expect(editorHidden.ok()).toBeTruthy();
    const editorHiddenBody = await editorHidden.json() as { announcements: Array<{ text: string; active: boolean }> };
    expect(editorHiddenBody.announcements.find(item => item.text === announcement)?.active).toBe(false);
    const publicHidden = await reader.request.get('/api/editorial/site-content');
    expect(publicHidden.ok()).toBeTruthy();
    const publicHiddenBody = await publicHidden.json() as { announcements: Array<{ text: string; active: boolean }> };
    expect(publicHiddenBody.announcements.some(item => item.text === announcement)).toBe(false);
    console.info('[bbk-modules] Announcements: save, anonymous display, hide and public read-back passed');
  } finally {
    await readerContext.close().catch(() => undefined);
    await editorContext.close().catch(() => undefined);
  }
});

test('Public complaint is processed in Inbox and internal note is persisted', async ({ browser }) => {
  test.setTimeout(90_000);
  const runId = process.env.BBK_E2E_RUN_ID || randomUUID().replaceAll('-', '').slice(0, 12);
  if (!appUrl) throw new Error('Staging app URL is missing.');
  const editorContext = await browser.newContext({ baseURL: appUrl.origin });
  const readerContext = await browser.newContext({ baseURL: appUrl.origin });
  const editor = await editorContext.newPage();
  const reader = await readerContext.newPage();
  try {
    console.info('[bbk-modules] Inbox: start editor login');
    await signInWithMfa(editor, email, password);

    const subject = `BBK E2E Inbox ${runId}`;
    await reader.goto('/aduan');
    await reader.getByLabel('Nama / inisial', { exact: true }).fill(`BBK E2E Reader ${runId}`);
    await reader.getByLabel('E-mel / nombor hubungan', { exact: true }).fill(`bbk-e2e-${runId}@example.invalid`);
    await reader.getByLabel('Isu ringkas', { exact: true }).fill(subject);
    await reader.getByLabel('Butiran', { exact: true }).fill(`Aduan ujian automatik staging ${runId}. Tiada tindakan dunia sebenar diminta.`);
    const submit = reader.waitForResponse(response =>
      response.url().includes('/api/public/messages') && response.request().method() === 'POST',
      { timeout: 15_000 });
    await reader.getByRole('button', { name: 'Hantar kepada editor', exact: true }).click();
    const response = await submit;
    const receipt = await response.json().catch(() => ({})) as { code?: string; referenceNumber?: string; accessCode?: string; error?: string };
    expect(response.status(), `Public message HTTP ${response.status()}: ${receipt.error ?? ''}`).toBe(201);
    expect(receipt.code).toBe('SAVED');
    expect(receipt.referenceNumber).toBeTruthy();
    expect(receipt.accessCode).toBeTruthy();
    await expect(reader.getByRole('heading', { name: 'Mesej berjaya diterima' })).toBeVisible();
    console.info('[bbk-modules] Inbox: public complaint saved with receipt');

    const load = editor.waitForResponse(response =>
      response.url().includes('/api/editorial/inbox') && response.request().method() === 'GET',
      { timeout: 15_000 });
    await editor.getByRole('button', { name: 'Peti Mesej', exact: true }).click();
    expect((await load).ok()).toBeTruthy();
    const row = editor.locator('.review-queue-item').filter({ hasText: subject });
    await expect(row).toBeVisible();
    await row.click();
    const note = `Nota dalaman E2E ${runId}`;
    const statusField = editor.locator('#bbk-inbox-status');
    const actionField = editor.locator('#bbk-inbox-action');
    const noteField = editor.locator('#bbk-inbox-note');
    await expect(statusField).toBeVisible({ timeout: 10_000 });
    await expect(actionField).toBeVisible({ timeout: 10_000 });
    await expect(noteField).toBeVisible({ timeout: 10_000 });
    await statusField.selectOption('reviewing');
    await actionField.selectOption('internal_note');
    await noteField.fill(note);
    const saveNote = editor.waitForResponse(response =>
      response.url().includes('/api/editorial/inbox') && response.request().method() === 'POST',
      { timeout: 15_000 });
    await editor.getByRole('button', { name: 'Simpan tindakan', exact: true }).click();
    const saved = await saveNote;
    const savedBody = await saved.json().catch(() => ({})) as { code?: string; error?: string };
    expect(saved.ok(), `Inbox action HTTP ${saved.status()}: ${savedBody.error ?? ''}`).toBeTruthy();
    expect(savedBody.code).toBe('SAVED');
    const inboxRead = await editor.request.get('/api/editorial/inbox');
    expect(inboxRead.ok()).toBeTruthy();
    const data = await inboxRead.json() as {
      messages: Array<{ id: string; subject: string; status: string }>;
      communications: Array<{ complaint_id: string; event_type: string; body: string }>;
    };
    const message = data.messages.find(item => item.subject === `[Aduan kejiranan] ${subject}`);
    expect(message?.status).toBe('reviewing');
    expect(data.communications.some(item =>
      item.complaint_id === message?.id && item.event_type === 'internal_note' && item.body === note,
    )).toBe(true);
    console.info('[bbk-modules] Inbox: editor status and internal note persisted');
  } finally {
    await readerContext.close().catch(() => undefined);
    await editorContext.close().catch(() => undefined);
  }
});

test('User Management suspends and restores staging accounts; Analytics reads live data', async ({ browser }) => {
  test.setTimeout(90_000);
  if (!appUrl) throw new Error('Staging app URL is missing.');
  const context = await browser.newContext({ baseURL: appUrl.origin });
  const page = await context.newPage();
  let journalistId: string | undefined;
  let assistantId: string | undefined;

  async function currentRoleStatus(userId: string, role: string) {
    const response = await page.request.get('/api/editorial/team');
    if (!response.ok()) return 'unavailable';
    const data = await response.json() as { roles: Array<{ user_id: string; role: string; status: string }> };
    return data.roles.find(item => item.user_id === userId && item.role === role)?.status ?? 'missing';
  }

  async function waitForRoleStatus(userId: string, role: string, status: string) {
    await expect.poll(() => currentRoleStatus(userId, role), { timeout: 10_000, intervals: [250, 500, 1000] }).toBe(status);
  }

  async function clickPromptAction(row: ReturnType<typeof page.locator>, buttonName: string, note: string) {
    // Handle the modal while the click is being dispatched; a synchronous
    // window.prompt can block the browser input event until the dialog is accepted.
    const dialogHandled = page.waitForEvent('dialog').then(async dialog => {
      expect(dialog.type()).toBe('prompt');
      await dialog.accept(note);
    });
    await row.getByRole('button', { name: buttonName, exact: true }).click();
    await dialogHandled;
  }

  async function restoreActive(userId: string | undefined, role: 'journalist' | 'assistant_chief_editor') {
    if (!userId) return;
    if (!supabaseUrl || !anonKey) throw new Error('E2E cleanup is missing the pinned staging Supabase configuration.');

    // This recovery path is deliberately independent of the Playwright page/context:
    // Playwright closes the browser context when a test times out.
    const loginResponse = await fetch(new URL('/auth/v1/token?grant_type=password', supabaseUrl), {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!loginResponse.ok) throw new Error(`E2E cleanup could not re-authenticate the staging Chief Editor (HTTP ${loginResponse.status}).`);
    const login = await loginResponse.json() as { access_token?: string };
    if (!login.access_token) throw new Error('E2E cleanup did not receive a staging Chief Editor access token.');

    const headers = {
      apikey: anonKey,
      Authorization: `Bearer ${login.access_token}`,
      'content-type': 'application/json',
    };
    const queryStatus = async () => {
      const url = new URL('/rest/v1/editorial_roles', supabaseUrl);
      url.searchParams.set('select', 'status');
      url.searchParams.set('user_id', `eq.${userId}`);
      url.searchParams.set('role', `eq.${role}`);
      const response = await fetch(url, { headers });
      if (!response.ok) throw new Error(`E2E cleanup could not read ${role} status (HTTP ${response.status}).`);
      const rows = await response.json() as Array<{ status: string }>;
      return rows[0]?.status ?? 'missing';
    };

    try {
      const status = await queryStatus();
      if (status === 'active') return;
      if (status !== 'suspended') throw new Error(`E2E cleanup expected ${role} to be suspended or active; received ${status}.`);

      const rpcName = role === 'journalist' ? 'bbk_set_journalist_status' : 'bbk_set_assistant_chief_status';
      const response = await fetch(new URL(`/rest/v1/rpc/${rpcName}`, supabaseUrl), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          p_user_id: userId,
          p_status: 'active',
          p_note: 'Pemulihan automatik E2E: pulihkan identiti staging kepada status aktif asal.',
        }),
      });
      if (!response.ok) throw new Error(`E2E cleanup could not reactivate ${role} (HTTP ${response.status}).`);
      const result = await response.json() as { status?: string };
      if (result.status !== 'active' || await queryStatus() !== 'active') {
        throw new Error(`E2E cleanup could not verify ${role} returned to active status.`);
      }
    } finally {
      await fetch(new URL('/auth/v1/logout', supabaseUrl), { method: 'POST', headers }).catch(() => undefined);
    }
  }

  try {
    console.info('[bbk-modules] User Management: start editor login');
    await signInWithMfa(page, email, password);

    const teamResponse = await page.request.get('/api/editorial/team');
    expect(teamResponse.ok()).toBeTruthy();
    const team = await teamResponse.json() as {
      roles: Array<{ user_id: string; role: string; status: string }>;
      profiles: Array<{ user_id: string; full_name: string }>;
    };
    expect(team.roles.some(item => item.role === 'chief_editor' && item.status === 'active')).toBe(true);
    const journalist = team.roles.find(item => item.role === 'journalist' && item.status === 'active');
    const assistant = team.roles.find(item => item.role === 'assistant_chief_editor' && item.status === 'active');
    expect(journalist, 'A dedicated active staging Journalist identity is required.').toBeTruthy();
    expect(assistant, 'A dedicated active staging Assistant identity is required.').toBeTruthy();
    journalistId = journalist!.user_id;
    assistantId = assistant!.user_id;

    await page.getByRole('button', { name: 'Pengurusan Pengguna', exact: true }).click();
    const journalistName = team.profiles.find(item => item.user_id === journalistId)?.full_name || journalistId;
    const assistantName = team.profiles.find(item => item.user_id === assistantId)?.full_name || assistantId;
    const journalistRow = page.locator('.team-member-row').filter({ hasText: journalistName });
    const assistantRow = page.locator('.team-member-row').filter({ hasText: assistantName });
    await expect(journalistRow).toBeVisible();
    await expect(assistantRow).toBeVisible();

    await clickPromptAction(
      assistantRow,
      'Gantung Assistant',
      'Ujian E2E staging: penggantungan sementara dan pemulihan segera.',
    );
    await waitForRoleStatus(assistantId, 'assistant_chief_editor', 'suspended');
    await expect(assistantRow).toContainText('suspended');
    await expect(assistantRow.getByRole('button', { name: 'Aktifkan Assistant', exact: true })).toBeVisible();
    console.info('[bbk-modules] User Management: Assistant suspension persisted');

    await clickPromptAction(
      assistantRow,
      'Aktifkan Assistant',
      'Ujian E2E staging: aktifkan semula selepas pengesahan penggantungan.',
    );
    await waitForRoleStatus(assistantId, 'assistant_chief_editor', 'active');
    await expect(assistantRow).toContainText('active');
    console.info('[bbk-modules] User Management: Assistant reactivation persisted');

    await clickPromptAction(
      journalistRow,
      'Gantung',
      'Ujian E2E staging: penggantungan sementara dan pemulihan segera.',
    );
    await waitForRoleStatus(journalistId, 'journalist', 'suspended');
    await expect(journalistRow).toContainText('suspended');
    await expect(journalistRow.getByRole('button', { name: 'Aktifkan semula', exact: true })).toBeVisible();
    console.info('[bbk-modules] User Management: Journalist suspension persisted');

    await clickPromptAction(
      journalistRow,
      'Aktifkan semula',
      'Ujian E2E staging: aktifkan semula selepas pengesahan penggantungan.',
    );
    await waitForRoleStatus(journalistId, 'journalist', 'active');
    await expect(journalistRow).toContainText('active');
    console.info('[bbk-modules] User Management: Journalist reactivation and capacity restoration passed');

    // Safe invitation guard: reuse the already-authenticated staging Chief email.
    // The database must reject an existing Auth identity before writing an invite,
    // outbox row, or reserving a journalist capacity slot.
    const beforeInvite = await page.request.get('/api/editorial/team');
    expect(beforeInvite.ok()).toBeTruthy();
    const beforeInviteData = await beforeInvite.json() as {
      roles: Array<{ user_id: string; role: string; status: string }>;
      invitations: Array<{ id: string; email: string; status: string }>;
    };
    const duplicateInvitation = await page.request.post('/api/editorial/team', {
      data: { action: 'invite', targetRole: 'journalist', email },
    });
    expect(duplicateInvitation.status()).toBe(409);
    const afterInvite = await page.request.get('/api/editorial/team');
    expect(afterInvite.ok()).toBeTruthy();
    const afterInviteData = await afterInvite.json() as {
      roles: Array<{ user_id: string; role: string; status: string }>;
      invitations: Array<{ id: string; email: string; status: string }>;
    };
    expect(afterInviteData.invitations.map(item => item.id).sort())
      .toEqual(beforeInviteData.invitations.map(item => item.id).sort());
    expect(afterInviteData.roles.map(item => `${item.user_id}:${item.role}:${item.status}`).sort())
      .toEqual(beforeInviteData.roles.map(item => `${item.user_id}:${item.role}:${item.status}`).sort());
    console.info('[bbk-modules] User Management: duplicate Auth identity invitation rejected without mutation');

    const analytics = await page.request.get('/api/analytics');
    expect(analytics.ok()).toBeTruthy();
    await page.getByRole('button', { name: 'Analytics', exact: true }).click();
    await expect(page.locator('.admin-module-stack')).toBeVisible();
    console.info('[bbk-modules] Analytics endpoint and dashboard render passed');
  } finally {
    // If any assertion or browser action fails between suspension and restoration,
    // compensate through the same guarded editor API before closing the session.
    let cleanupError: unknown;
    try { await restoreActive(journalistId, 'journalist'); }
    catch (error) { cleanupError = error; console.error(error); }
    try { await restoreActive(assistantId, 'assistant_chief_editor'); }
    catch (error) { cleanupError ??= error; console.error(error); }
    await context.close().catch(() => undefined);
    if (cleanupError) throw cleanupError;
  }
});
