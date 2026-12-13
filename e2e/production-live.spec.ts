import { test, expect } from '@playwright/test';
import { publicFallbackArticles } from '../lib/public-fallback';

const publicRoutes = [
  '/',
  '/carian',
  '/arkib',
  '/galeri',
  '/kalendar',
  '/kategori/berita-komuniti',
  '/tentang-kami',
  '/aduan',
  '/hubungi-editor',
  '/laporan-khas',
  '/polisi-editorial',
  '/polisi-privasi',
];

test('production public routes return successfully without browser runtime errors', async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));

  for (const route of publicRoutes) {
    const response = await page.goto(route);
    expect(response?.status(), `${route} should return HTTP 200`).toBe(200);
    await expect(page.locator('body')).not.toContainText('Application error');
  }

  expect(runtimeErrors).toEqual([]);
});

test('production masthead displays the approved publication name and slogan', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);

  await expect(page).toHaveTitle('Buletin Bukit Kepayang');
  const wordmark = page.locator('.masthead .wordmark-title');
  await expect(wordmark).toHaveText('BULETIN BUKIT KEPAYANG');
  await expect(wordmark).toHaveAttribute('aria-label', 'BULETIN BUKIT KEPAYANG');
  await expect(wordmark.locator('.wordmark-initial')).toHaveCount(3);
  await expect(wordmark.locator('.wordmark-rest')).toHaveText(['ULETIN', 'UKIT', 'EPAYANG']);
  await expect(wordmark.locator('.wordmark-initial').nth(0)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(wordmark.locator('.wordmark-initial').nth(0)).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(wordmark.locator('.wordmark-initial').nth(1)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(wordmark.locator('.wordmark-initial').nth(2)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(wordmark.locator('.wordmark-rest').first()).toHaveCSS('color', 'rgb(1, 48, 30)');
  await expect(wordmark).toHaveCSS('white-space', 'nowrap');
  const titleMetrics = await wordmark.evaluate((element) => {
    const style = getComputedStyle(element);
    return { height: element.getBoundingClientRect().height, fontSize: Number.parseFloat(style.fontSize) };
  });
  expect(titleMetrics.height).toBeLessThanOrEqual(titleMetrics.fontSize * 1.3);
  await expect(page.locator('.masthead .wordmark-slogan')).toContainText(
    'Aspirasi Kita, Cerita Kita, Komuniti Kita.',
  );
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
    'content',
    'Buletin Bukit Kepayang',
  );
});

test('all 14 published articles render their title and load a real hero image', async ({ page }) => {
  expect(publicFallbackArticles).toHaveLength(14);

  for (const article of publicFallbackArticles) {
    const response = await page.goto(`/berita/${article.slug}`);
    expect(response?.status(), `Article ${article.slug} should return HTTP 200`).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: article.title })).toBeVisible();

    const hero = page.locator('.article-hero img');
    await expect(hero).toBeVisible();
    await expect.poll(
      () => hero.evaluate((element) => (element as HTMLImageElement).naturalWidth),
      { message: `Hero image for ${article.slug} should load` },
    ).toBeGreaterThan(0);
  }
});

test('public APIs return valid published content and do not expose the editorial inbox', async ({ request }) => {
  const articlesResponse = await request.get('/api/editorial/articles');
  expect(articlesResponse.status()).toBe(200);
  const articlesPayload = await articlesResponse.json();
  expect(Array.isArray(articlesPayload.articles)).toBeTruthy();
  expect(articlesPayload.articles.length).toBeGreaterThanOrEqual(14);

  const homepageResponse = await request.get('/api/public/homepage-layout');
  expect(homepageResponse.status()).toBe(200);
  const homepagePayload = await homepageResponse.json();
  expect(Array.isArray(homepagePayload.layout?.sections)).toBeTruthy();

  const calendarResponse = await request.get('/api/public/calendar');
  expect(calendarResponse.status()).toBe(200);
  expect(Array.isArray((await calendarResponse.json()).events)).toBeTruthy();

  const identityResponse = await request.get('/api/public/site-identity');
  expect(identityResponse.status()).toBe(200);

  const inboxResponse = await request.get('/api/editorial/inbox');
  expect([401, 403]).toContain(inboxResponse.status());
});

test('production mobile pages fit a 375px viewport and the navigation drawer works', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });

  for (const route of ['/', '/galeri', '/kalendar', '/kategori/berita-komuniti', '/tentang-kami']) {
    const response = await page.goto(route);
    expect(response?.status(), `${route} should return HTTP 200 on mobile`).toBe(200);

    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(widths.document, `${route} should not overflow horizontally`).toBeLessThanOrEqual(widths.viewport + 1);

    if (route === '/') {
      const masthead = page.locator('.masthead .wordmark-title');
      await expect(masthead).toHaveText('BULETIN BUKIT KEPAYANG');
      await expect(masthead.locator('.wordmark-initial')).toHaveCount(3);
      await expect(masthead.locator('.wordmark-rest')).toHaveText(['ULETIN', 'UKIT', 'EPAYANG']);
      const metrics = await masthead.evaluate((element) => {
        const title = element.getBoundingClientRect();
        const words = Array.from(element.querySelectorAll('.wordmark-word')).map((word) => {
          const rect = word.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        });
        return {
          title: { left: title.left, right: title.right, top: title.top, bottom: title.bottom },
          words,
          viewport: document.documentElement.clientWidth,
          text: element.textContent?.replace(/\\s+/g, ' ').trim(),
        };
      });
      expect(metrics.text).toBe('B ULETIN B UKIT K EPAYANG');
      expect(metrics.title.left).toBeGreaterThanOrEqual(0);
      expect(metrics.title.right).toBeLessThanOrEqual(metrics.viewport + 1);
      expect(metrics.words).toHaveLength(3);
      for (const word of metrics.words) {
        expect(word.left).toBeGreaterThanOrEqual(0);
        expect(word.right).toBeLessThanOrEqual(metrics.viewport + 1);
        expect(word.bottom).toBeGreaterThan(word.top);
      }
    }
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
