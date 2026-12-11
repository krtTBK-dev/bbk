import { randomUUID } from 'node:crypto';
import { test, expect } from './fixtures';
import { DEFAULT_IDENTITY, type IdentityConfig } from '../lib/site-identity';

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


    // Upload one image to the newsroom media library.
    await page.getByRole('button', { name: 'Media Library', exact: true }).click();
    await page.getByRole('button', { name: 'Tambah media' }).click();
    await page.getByLabel('Nama aset').fill(mediaName);
    await page.getByLabel('Pilih fail').setInputFiles(mediaPath);
    await page.getByLabel('Kredit jurugambar / pemilik').fill('Kredit ujian dalaman');
    const mediaUpload = page.waitForResponse((response) =>
      response.url().includes('/api/editorial/media') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Simpan aset' }).click();
    const uploadResponse = await mediaUpload;
    expect(uploadResponse.status()).toBe(201);
    const uploadResult = await uploadResponse.json() as {
      asset: { id: string; url: string; storagePath: string };
    };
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
