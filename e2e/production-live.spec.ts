import { test, expect } from '@playwright/test';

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

test('production sitemap is publicly readable XML and includes published article URLs', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/xml/i);

  const xml = await response.text();
  expect(xml).toMatch(/^<\?xml|^<urlset/i);
  expect(xml).toContain('<urlset');
  expect(xml).toContain('https://bbk.krtbukitkepayang.workers.dev/');
  expect(xml).toContain('/berita/');
  expect((xml.match(/<url>/g) ?? []).length).toBeGreaterThanOrEqual(14);
});

test('top utility bar links to the official Facebook and YouTube channels side by side', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);

  const facebook = page.locator('.utility-links a.social-fb');
  const youtube = page.locator('.utility-links a.social-youtube');
  await expect(facebook).toHaveAttribute('href', 'https://www.facebook.com/krttbk');
  await expect(youtube).toHaveAttribute('href', 'https://www.youtube.com/@KRTBukitKepayang/featured');
  await expect(youtube).toHaveAttribute('target', '_blank');
  await expect(youtube).toHaveAttribute('rel', 'noopener noreferrer');
  const orderIsAdjacent = await facebook.evaluate((element) =>
    element.nextElementSibling?.matches('a.social-youtube') ?? false
  );
  expect(orderIsAdjacent).toBeTruthy();
  await expect(youtube).toHaveAttribute('aria-label', 'Saluran YouTube rasmi KRT Bukit Kepayang');
});

test('production masthead displays the approved publication name and slogan', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);

  await expect(page).toHaveTitle('Buletin Bukit Kepayang | Portal Berita & Info Komuniti KRT');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    'Portal rasmi berita, aktiviti kejiranan, dan laporan komuniti Kawasan Rukun Tetangga (KRT) Taman Bukit Kepayang, Seremban 2.',
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /index, follow/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    'Buletin Bukit Kepayang - Info & Aktiviti Komuniti',
  );
  const wordmark = page.locator('.masthead .wordmark-title');
  await expect(wordmark).toHaveText('BULETIN BUKIT KEPAYANG');
  await expect(wordmark.locator('.wordmark-initial')).toHaveCount(0);
  await expect(wordmark.locator('.wordmark-rest')).toHaveCount(0);
  await expect(wordmark).toHaveCSS('color', 'rgb(1, 48, 30)');
  await expect(page.locator('.masthead .wordmark-slogan')).toContainText(
    'Aspirasi Kita, Cerita Kita, Komuniti Kita.',
  );
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
    'content',
    'Buletin Bukit Kepayang',
  );
});

// Drive acceptance from Supabase's current published projection, not a stale local fixture.
test('all currently published articles render their title and load a real hero image', async ({ page, request }) => {
  test.setTimeout(120_000);
  const contentResponse = await request.get('/api/public/portal-content');
  expect(contentResponse.status()).toBe(200);
  const content = await contentResponse.json();
  expect(Array.isArray(content.articles)).toBeTruthy();
  expect(content.articles.length).toBeGreaterThanOrEqual(14);

  for (const article of content.articles as Array<{ slug: string; title: string }>) {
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

test('the Bowling 1.0 article summary YouTube URL is clickable on production', async ({ page }) => {
  const slug = 'gelak-tawa-ukhuwah-semangat-kesukanan-warnai-pertandingan-bowling-1-0-krt-taman-bukit-kepa-a877b6';
  const response = await page.goto(`/berita/${slug}`);
  expect(response?.status()).toBe(200);

  const summaryLink = page.locator('.article-deck a.bbk-auto-link[href="https://www.youtube.com/watch?v=MvJKo5uDo6g"]');
  await expect(summaryLink).toBeVisible();
  await expect(summaryLink).toHaveAttribute('target', '_blank');
  await expect(summaryLink).toHaveAttribute('rel', 'noopener noreferrer');

  const bodyLink = page.locator('.article-body a.bbk-auto-link[href="https://youtu.be/MvJKo5uDo6g"]');
  await expect(bodyLink).toBeVisible();
  await expect(bodyLink).toHaveAttribute('target', '_blank');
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
      await expect(masthead).toBeVisible();
      await expect(masthead).toHaveText('BULETIN BUKIT KEPAYANG');
      await expect(masthead.locator('.wordmark-initial')).toHaveCount(0);
      const metrics = await masthead.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          left: rect.left,
          right: rect.right,
          viewport: document.documentElement.clientWidth,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        };
      });
      expect(metrics.left).toBeGreaterThanOrEqual(0);
      expect(metrics.right).toBeLessThanOrEqual(metrics.viewport + 1);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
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
