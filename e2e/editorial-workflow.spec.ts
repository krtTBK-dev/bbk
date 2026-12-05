import { randomUUID } from 'node:crypto';
import { test, expect } from './fixtures';

const productionProjectRef = 'mplzoqudbzrevhehghbc';
const productionWorkerHost = 'bbk.krtbukitkepayang.workers.dev';
const stagingUrl = process.env.BBK_E2E_STAGING_URL ?? '';
const projectRef = process.env.BBK_E2E_PROJECT_REF ?? '';
const supabaseUrl = process.env.BBK_E2E_SUPABASE_URL ?? '';
const anonKey = process.env.BBK_E2E_SUPABASE_ANON_KEY ?? '';
const email = process.env.BBK_E2E_EDITOR_EMAIL ?? '';
const password = process.env.BBK_E2E_EDITOR_PASSWORD ?? '';
const mutationApproval = process.env.BBK_E2E_STAGING_MUTATION_APPROVAL ?? '';

let stagingAllowed = false;
try {
  const app = new URL(stagingUrl);
  const supabase = new URL(supabaseUrl);
  stagingAllowed = process.env.BBK_E2E_TARGET === 'staging'
    && mutationApproval === 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET'
    && app.protocol === 'https:'
    && app.hostname !== productionWorkerHost
    && projectRef.length > 0
    && projectRef !== productionProjectRef
    && supabase.protocol === 'https:'
    && supabase.hostname.split('.')[0] === projectRef
    && anonKey.length > 0
    && email.trim().toLowerCase() === 'krtbukitkepayang@gmail.com'
    && password.length > 0;
} catch {
  stagingAllowed = false;
}

test.skip(!stagingAllowed, 'Editor acceptance mutates a verified non-production Supabase target only.');

test('Chief Editor draft, edit, publish, retract, media upload, logout and persistence acceptance', async ({ browser }) => {
  const appUrl = new URL(stagingUrl);
  const siteContext = await browser.newContext({ baseURL: appUrl.origin });
  const page = await siteContext.newPage();
  const title = `BBK E2E ${randomUUID().slice(0, 8)}`;
  const editedTitle = `${title} dikemas kini`;
  let articleId = '';
  let articleSlug = '';
  const mediaName = `BBK E2E Media ${randomUUID().slice(0, 8)}`;
  const mediaPath = `e2e/fixtures/one-pixel.png`;
  let mediaStoragePath = '';
  let mediaId = '';
  let accessToken = '';
  let articleExists = false;

  async function signIn() {
    await page.goto(`${appUrl.origin}/login`);
    await page.getByLabel('E-mel rasmi').fill(email);
    await page.getByLabel('Kata laluan').fill(password);
    await page.getByRole('button', { name: 'Log Masuk' }).click();
    await expect(page).toHaveURL(/\/admin(?:\?.*)?$/);
    await expect(page.getByText('Log masuk sebagai')).toBeVisible();
  }

  try {
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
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

    await page.reload();
    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('button', { name: 'Log keluar' }).click();
    await expect(page).toHaveURL(/\/login/);

    await signIn();
    await page.getByRole('button', { name: 'Semakan editorial' }).click();
    await page.getByRole('button', { name: /^Semua/ }).click();
    await page.getByRole('button', { name: new RegExp(title) }).click();
    await page.getByLabel('Tajuk utama').fill(editedTitle);
    await page.getByLabel('Kandungan laporan').fill('Draf diedit selepas sesi editor baharu.');
    await page.getByRole('button', { name: 'Simpan suntingan' }).click();
    await expect(page.getByText('Suntingan disimpan dan direkodkan dalam sejarah editorial.')).toBeVisible();
    await page.getByRole('button', { name: 'Luluskan' }).click();

    await page.getByRole('button', { name: 'Artikel', exact: true }).click();
    const publicationRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await publicationRow.getByRole('button', { name: 'Terbit' }).click();
    const publishDialog = page.getByRole('dialog');
    await expect(publishDialog.getByRole('heading', { name: 'Terbitkan sekarang?' })).toBeVisible();
    await publishDialog.getByRole('button', { name: 'Terbitkan sekarang' }).click();
    await expect(page.getByText('Artikel diterbitkan dalam pangkalan data editorial.')).toBeVisible();

    const anonymous = await browser.newContext({ baseURL: appUrl.origin });
    const anonymousPage = await anonymous.newPage();
    await anonymousPage.goto(`${appUrl.origin}/berita/${articleSlug}`);
    await expect(anonymousPage.getByRole('heading', { name: editedTitle })).toBeVisible();
    await anonymous.close();

    const retractRow = page.locator('.publication-row').filter({ hasText: editedTitle });
    await retractRow.getByRole('button', { name: 'Tarik balik' }).click();
    const retractDialog = page.getByRole('dialog');
    await retractDialog.getByLabel('Alasan penarikan balik (wajib)').fill('Pembersihan ujian penerimaan bukan editorial.');
    await retractDialog.getByRole('button', { name: 'Tarik balik' }).click();
    const anonymousAfterRetract = await browser.newContext({ baseURL: appUrl.origin });
    const withdrawnPage = await anonymousAfterRetract.newPage();
    await withdrawnPage.goto(`${appUrl.origin}/berita/${articleSlug}`);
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

    await page.reload();
    await page.getByRole('button', { name: 'Media', exact: true }).click();
    await expect(page.getByText(mediaName)).toBeVisible();
    await page.getByRole('button', { name: 'Log keluar' }).click();
    await expect(page).toHaveURL(/\/login/);
  } finally {
    if (mediaId && accessToken) {
      await fetch(`${supabaseUrl}/rest/v1/editorial_media?id=eq.${encodeURIComponent(mediaId)}`, {
        method: 'PATCH',
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ deleted_at: new Date().toISOString() }),
      }).catch(() => undefined);
    }
    if (mediaStoragePath && accessToken) {
      await fetch(`${supabaseUrl}/storage/v1/object/newsroom-media/${mediaStoragePath}`, {
        method: 'DELETE',
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
      }).catch(() => undefined);
    }
    if (articleExists && articleId && accessToken) {
      await fetch(`${supabaseUrl}/rest/v1/rpc/delete_editorial_article`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_article_id: articleId, p_note: 'Pembersihan automatik rekod ujian bukan editorial.' }),
      }).catch(() => undefined);
    }
    await siteContext.close();
  }
});
