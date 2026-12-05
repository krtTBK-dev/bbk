import { test, expect } from './fixtures';

const publicRoutes = [
  '/', '/carian', '/arkib', '/galeri', '/kalendar',
  '/kategori/berita-komuniti', '/tentang-kami', '/aduan',
  '/hubungi-editor', '/laporan-khas', '/polisi-editorial', '/polisi-privasi',
];

test('homepage exposes a deliberate empty-publication state when Supabase is not configured', async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Edisi pertama sedang disediakan.' })).toBeVisible();
  await expect(page.getByText('Belum ada artikel yang diterbitkan.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Buka newsroom' })).toBeVisible();
  expect(runtimeErrors).toEqual([]);
});

test('public routes render without requiring a visitor account', async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  for (const route of publicRoutes) {
    const response = await page.goto(route);
    expect(response?.status(), `${route} should return a successful page`).toBe(200);
    await expect(page.locator('body')).not.toContainText('Application error');
  }
  expect(runtimeErrors).toEqual([]);
});

test('anonymous users cannot enter the newsroom or mutate editorial data', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login\?error=configuration/);
  await expect(page.getByRole('heading', { name: 'Log masuk newsroom' })).toBeVisible();
  await expect(page.getByText('Pendaftaran awam tidak tersedia.')).toBeVisible();

  const publicApi = await page.request.get('/api/editorial/articles');
  expect(publicApi.status()).toBe(503);
  expect((await publicApi.json()).error).toContain('Supabase belum dikonfigurasi');

  const mutation = await page.evaluate(async () => {
    const response = await fetch('/api/editorial/articles', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ article: {}, review: {} }),
    });
    return { status: response.status, body: await response.json() };
  });
  expect(mutation.status).toBe(503);
  expect(mutation.body.error).toContain('belum dikonfigurasi');
});

test('mobile public pages have no horizontal page overflow and the menu opens', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const route of ['/', '/galeri', '/kalendar', '/kategori/berita-komuniti', '/tentang-kami']) {
    await page.goto(route);
    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(widths.document, `${route} should fit a 375px viewport`).toBeLessThanOrEqual(widths.viewport + 1);
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'Buka menu' }).click();
  await expect(page.getByRole('navigation', { name: /mudah|menu|kategori/i }).first()).toBeVisible();
});

test('unknown and retracted article URLs show a non-public empty state', async ({ page }) => {
  const response = await page.goto('/berita/bbk-e2e-not-a-published-article');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Laporan ini belum diterbitkan.' })).toBeVisible();
});
