import { test, expect } from './fixtures';
import { publicFallbackArticles } from '../lib/public-fallback';

const publicRoutes = [
  '/', '/carian', '/arkib', '/galeri', '/kalendar',
  '/kategori/berita-komuniti', '/tentang-kami', '/aduan',
  '/hubungi-editor', '/laporan-khas', '/polisi-editorial', '/polisi-privasi',
];

test('homepage renders the checked-in public edition without a backend', async ({ page }) => {
  const runtimeErrors: string[] = [];
  const backendRequests: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  page.on('request', (request) => {
    if (/\/api\/(editorial|internal\/editorial)|supabase/i.test(request.url())) backendRequests.push(request.url());
  });
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Edisi pertama sedang disediakan.' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Lihat arkib semua berita' })).toBeVisible();
  await expect(page.getByText('Bukit Kepayang: khazanah hijau di tengah pembangunan', { exact: false }).first()).toBeVisible();
  expect(runtimeErrors).toEqual([]);
  expect(backendRequests).toEqual([]);
});

test('public article, category, archive and gallery content is available', async ({ page }) => {
  await page.goto('/berita/bukit-kepayang-khazanah-hijau-di-tengah-pembangunan');
  await expect(page.getByRole('heading', { name: 'Bukit Kepayang: khazanah hijau di tengah pembangunan' })).toBeVisible();
  await expect(page.locator('.article-body')).toContainText('Penduduk yang ingin mendaki dinasihatkan menyemak keadaan semasa terlebih dahulu.');
  const image = page.locator('.article-hero img');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  await page.goto('/kategori/kesihatan-alam-sekitar');
  await expect(page.getByText('Bukit Kepayang: khazanah hijau di tengah pembangunan', { exact: false }).first()).toBeVisible();
  await page.goto('/arkib');
  await expect(page.getByText('14 laporan ditemui')).toBeVisible();
  await page.goto('/galeri');
  await expect(page.locator('.gallery-tile').first()).toBeVisible();
});

test('all snapshot articles open with full text and a loaded public image', async ({ page }) => {
  expect(publicFallbackArticles).toHaveLength(14);
  for (const article of publicFallbackArticles) {
    await page.goto(`/berita/${article.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: article.title })).toBeVisible();
    const finalParagraph = (article.body.split(/\n\s*\n/).filter(Boolean).at(-1) ?? article.body).replace(/\*\*/g, '');
    await expect(page.locator('.article-body')).toContainText(finalParagraph.slice(0, 60));
    await expect.poll(() => page.locator('.article-hero img').evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
});

test('public routes are available anonymously; editorial routes and APIs are absent', async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  for (const route of publicRoutes) {
    const response = await page.goto(route);
    expect(response?.status(), `${route} should return a successful page`).toBe(200);
    await expect(page.locator('body')).not.toContainText('Application error');
  }
  for (const route of ['/admin', '/login', '/onboarding', '/journalist', '/reset-password', '/api/editorial/articles']) {
    expect((await page.request.get(route)).status(), `${route} is absent in public-only release`).toBe(404);
  }
  expect(runtimeErrors).toEqual([]);
});

test('mobile public pages fit the viewport and the navigation menu works', async ({ page }) => {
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
  const drawer = page.getByRole('dialog', { name: 'Menu navigasi' });
  await expect(drawer).toBeVisible();
  await drawer.locator('.drawer-nav').getByRole('link', { name: 'Berita Komuniti' }).click();
  await expect(page).toHaveURL(/\/kategori\/berita-komuniti$/);
  await expect(drawer).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('unknown article URLs are not served as published articles', async ({ page }) => {
  const response = await page.goto('/berita/bbk-e2e-not-a-published-article');
  expect(response?.status()).toBe(404);
});
