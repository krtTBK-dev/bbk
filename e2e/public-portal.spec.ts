import { test, expect } from './fixtures';
import { categories, initialNewsroomState } from '../lib/data';
import { publicFallbackArticles } from '../lib/public-fallback';
import { EDITORIAL_INITIAL_FETCH_TIMEOUT_MS } from '../lib/editorial-fetch-timeout';

const publicRoutes = [
  '/', '/carian', '/arkib', '/galeri', '/kalendar',
  '/kategori/berita-komuniti', '/tentang-kami', '/aduan',
  '/hubungi-editor', '/laporan-khas', '/polisi-editorial', '/polisi-privasi',
  '/dunia-perniagaan-digital', '/direktori-perniagaan',
];

test('successful empty Supabase responses replace the snapshot, including categories', async ({ page }) => {
  test.skip(process.env.BBK_E2E_MOCK_BACKEND !== '1', 'Run this case with BBK_E2E_MOCK_BACKEND=1.');
  await page.route('**/api/editorial/articles', (route) => route.fulfill({ json: { articles: [] } }));
  await page.route('**/api/editorial/site-content', (route) => route.fulfill({ json: { settings: initialNewsroomState.settings, announcements: [] } }));
  await page.route('**/api/editorial/categories', (route) => route.fulfill({ json: { categories: [] } }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Edisi pertama sedang disediakan.' })).toBeVisible();
  await expect(page.getByText('Bukit Kepayang: khazanah hijau di tengah pembangunan', { exact: false })).toHaveCount(0);
  await expect(page.locator('.main-nav').getByRole('link', { name: 'Ekonomi' })).toHaveCount(0);
  await page.goto('/berita/bukit-kepayang-khazanah-hijau-di-tengah-pembangunan');
  await expect(page.getByRole('heading', { name: 'Laporan ini belum diterbitkan.' })).toBeVisible();
});

test('normal backend verification is not shown as a diagnostic to public readers', async ({ page }) => {
  test.skip(process.env.BBK_E2E_MOCK_BACKEND !== '1', 'Run this case with BBK_E2E_MOCK_BACKEND=1.');
  await page.route('**/api/editorial/articles', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await route.fulfill({ json: { articles: [] } });
  });
  await page.route('**/api/editorial/site-content', (route) => route.fulfill({ json: { settings: initialNewsroomState.settings, announcements: [] } }));
  await page.route('**/api/editorial/categories', (route) => route.fulfill({ json: { categories: [] } }));
  await page.goto('/');
  await expect(page.locator('.page-loading')).toBeVisible();
  await expect(page.locator('.public-source-status')).toHaveCount(0);
  await expect(page.getByText('Menyediakan muka akhbar…')).toHaveCount(0);
});

test('configured backend failure hides snapshots and recovers on retry', async ({ page }) => {
  test.skip(process.env.BBK_E2E_MOCK_BACKEND !== '1', 'Run this case with BBK_E2E_MOCK_BACKEND=1.');
  let articleAttempts = 0;
  const recoveredArticle = {
    ...publicFallbackArticles[0],
    id: 'e2e-backend-recovered',
    slug: 'backend-recovered',
    title: 'Kandungan Supabase selepas pemulihan',
    status: 'published' as const,
    publishedAt: new Date(Date.now() - 1_000).toISOString(),
  };
  await page.route('**/api/editorial/articles', (route) => {
    articleAttempts += 1;
    return route.fulfill(articleAttempts === 1
      ? { status: 503, json: { error: 'unavailable' } }
      : { json: { articles: [recoveredArticle] } });
  });
  await page.route('**/api/editorial/site-content', (route) => route.fulfill({ json: { settings: initialNewsroomState.settings, announcements: [] } }));
  await page.route('**/api/editorial/categories', (route) => route.fulfill({ json: { categories: [] } }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Edisi pertama sedang disediakan.' })).toBeVisible();
  await expect(page.locator('.public-source-status')).toContainText('Sebahagian kandungan portal belum dapat dimuatkan');
  await expect(page.locator('.public-source-status')).not.toContainText(/Supabase|Backend/i);
  await expect(page.locator('.main-nav').getByRole('link', { name: 'Ekonomi' })).toHaveCount(1);
  await expect(page.getByText('Bukit Kepayang: khazanah hijau di tengah pembangunan', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cuba semula' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kandungan Supabase selepas pemulihan' })).toBeVisible();
  await expect(page.locator('.public-source-status')).toHaveCount(0);
  await page.goto('/berita/bukit-kepayang-khazanah-hijau-di-tengah-pembangunan');
  await expect(page.getByRole('heading', { name: 'Laporan ini belum diterbitkan.' })).toBeVisible();
  await page.goto('/kategori/ekonomi');
  await expect(page.getByRole('heading', { name: 'Kategori tidak ditemui' })).toBeVisible();
});

test('slow configured backend is aborted at the initial fetch deadline', async ({ page }) => {
  test.skip(process.env.BBK_E2E_MOCK_BACKEND !== '1', 'Run this case with BBK_E2E_MOCK_BACKEND=1.');
  await page.route('**/api/editorial/articles', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, EDITORIAL_INITIAL_FETCH_TIMEOUT_MS + 250));
    try { await route.fulfill({ json: { articles: [] } }); } catch { /* client timeout already aborted this request */ }
  });
  await page.route('**/api/editorial/site-content', (route) => route.fulfill({ json: { settings: initialNewsroomState.settings, announcements: [] } }));
  await page.route('**/api/editorial/categories', (route) => route.fulfill({ json: { categories: [] } }));
  await page.goto('/');
  await expect(page.locator('.public-source-status')).toContainText('Sebahagian kandungan portal belum dapat dimuatkan', { timeout: EDITORIAL_INITIAL_FETCH_TIMEOUT_MS + 5_000 });
  await expect(page.locator('.public-source-status')).not.toContainText(/Supabase|Backend|tidak memberi respons/i);
  await expect(page.getByRole('heading', { name: 'Edisi pertama sedang disediakan.' })).toBeVisible();
  await expect(page.getByText('Bukit Kepayang: khazanah hijau di tengah pembangunan', { exact: false })).toHaveCount(0);
});

test('homepage restores the checked-in public edition without Supabase', async ({ page }) => {
  test.skip(process.env.BBK_E2E_MOCK_BACKEND === '1', 'This assertion requires the deliberately unconfigured backend mode.');
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Edisi pertama sedang disediakan.' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Lihat arkib semua berita' })).toBeVisible();
  await expect(page.getByText('Bukit Kepayang: khazanah hijau di tengah pembangunan', { exact: false }).first()).toBeVisible();
  expect(runtimeErrors).toEqual([]);
});

test('original full article, category, archive and gallery content is available', async ({ page }) => {
  test.skip(process.env.BBK_E2E_MOCK_BACKEND === '1', 'This snapshot assertion requires the deliberately unconfigured backend mode.');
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

test('plain URLs in article bodies become safe clickable external links', async ({ page }) => {
  const linkedArticle = {
    ...publicFallbackArticles[0],
    id: 'e2e-plain-url-links',
    slug: 'e2e-plain-url-links',
    title: 'Ujian pautan dalam badan artikel',
    status: 'published' as const,
    publishedAt: new Date(Date.now() - 60_000).toISOString(),
    body: 'Scorecard: https://bowling-krt.vercel.app/\n\nTonton sorotan: https://youtu.be/MvJKo5uDo6g. Terima kasih.',
  };

  await page.route('**/api/editorial/articles', (route) =>
    route.fulfill({ json: { articles: [linkedArticle] } }),
  );
  await page.goto(`/berita/${linkedArticle.slug}`);

  await expect(page.getByRole('heading', { level: 1, name: linkedArticle.title })).toBeVisible();

  const scorecardLink = page.getByRole('link', { name: 'https://bowling-krt.vercel.app/', exact: true });
  await expect(scorecardLink).toHaveAttribute('href', 'https://bowling-krt.vercel.app/');
  await expect(scorecardLink).toHaveAttribute('target', '_blank');
  await expect(scorecardLink).toHaveAttribute('rel', 'noopener noreferrer');

  const youtubeLink = page.getByRole('link', { name: 'https://youtu.be/MvJKo5uDo6g', exact: true });
  await expect(youtubeLink).toHaveAttribute('href', 'https://youtu.be/MvJKo5uDo6g');
  await expect(youtubeLink).toHaveAttribute('target', '_blank');
  await expect(page.locator('.article-body')).toContainText('. Terima kasih.');
});

test('portal auto-links plain URLs in summaries, image captions, credits and dynamic reader text', async ({ page }) => {
  const linkedArticle = {
    ...publicFallbackArticles[0],
    id: 'e2e-global-auto-links',
    slug: 'e2e-global-auto-links',
    title: 'Ujian pemaut automatik seluruh portal',
    status: 'published' as const,
    publishedAt: new Date(Date.now() - 60_000).toISOString(),
    summary: 'Sorotan kejohanan: https://www.youtube.com/watch?v=MvJKo5uDo6g',
    imageCaptions: ['Kapsyen foto: https://example.com/kapsyen.'],
    imageCredit: 'Kredit gambar: https://example.com/kredit',
    publicSources: 'Rujukan tambahan: https://example.com/rujukan',
    body: 'Isi laporan: https://example.com/isi',
  };

  await page.route('**/api/editorial/articles', (route) =>
    route.fulfill({ json: { articles: [linkedArticle] } }),
  );
  await page.goto(`/berita/${linkedArticle.slug}`);

  await expect(page.getByRole('heading', { level: 1, name: linkedArticle.title })).toBeVisible();

  const expectedUrls = [
    'https://www.youtube.com/watch?v=MvJKo5uDo6g',
    'https://example.com/kapsyen',
    'https://example.com/kredit',
    'https://example.com/rujukan',
    'https://example.com/isi',
  ];

  for (const url of expectedUrls) {
    const link = page.locator(`a.bbk-auto-link[href="${url}"]`).first();
    await expect(link, `URL ${url} should become clickable`).toBeVisible();
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }

  // A later content update must be observed as well, not only the first render.
  await page.locator('.article-body').evaluate((element) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = 'Pautan kandungan dinamik: https://example.com/dinamik.';
    element.append(paragraph);
  });
  await expect(page.locator('a.bbk-auto-link[href="https://example.com/dinamik"]')).toBeVisible();
  await expect(page.locator('.article-body')).toContainText('.');
});

test('image credits in the homepage and gallery remain independently clickable', async ({ page }) => {
  const photoArticle = {
    ...publicFallbackArticles[0],
    id: 'e2e-image-credit-links',
    slug: 'e2e-image-credit-links',
    title: 'Ujian pautan kredit foto',
    status: 'published' as const,
    publishedAt: new Date(Date.now() - 60_000).toISOString(),
    photoStory: true,
    imageCredit: 'Kredit foto: https://example.com/kredit-foto',
  };

  await page.route('**/api/editorial/articles', (route) =>
    route.fulfill({ json: { articles: [photoArticle] } }),
  );

  await page.goto('/galeri');
  const galleryCredit = page.locator('.gallery-tile-overlay a.bbk-auto-link[href="https://example.com/kredit-foto"]');
  await expect(galleryCredit).toBeVisible();
  await expect(galleryCredit).toHaveAttribute('target', '_blank');

  await page.goto('/');
  const homepageCredit = page.locator('.photo-caption a.bbk-auto-link[href="https://example.com/kredit-foto"]');
  await expect(homepageCredit).toBeVisible();
  await expect(homepageCredit).toHaveAttribute('target', '_blank');
});

test('all 14 snapshot articles open with full text and a loaded original image', async ({ page }) => {
  test.skip(process.env.BBK_E2E_MOCK_BACKEND === '1', 'Snapshot articles are not authoritative in configured backend mode.');
  expect(publicFallbackArticles).toHaveLength(14);
  for (const article of publicFallbackArticles) {
    await page.goto(`/berita/${article.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: article.title })).toBeVisible();
    const finalParagraph = (article.body.split(/\n\s*\n/).filter(Boolean).at(-1) ?? article.body).replace(/\*\*/g, '');
    await expect(page.locator('.article-body')).toContainText(finalParagraph.slice(0, 60));
    await expect.poll(() => page.locator('.article-hero img').evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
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
  test.skip(process.env.BBK_E2E_MOCK_BACKEND === '1', 'This response assertion requires Supabase to be deliberately unconfigured.');
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login\?error=configuration/);
  await expect(page.getByRole('heading', { name: 'Log masuk newsroom' })).toBeVisible();
  await expect(page.getByText('Pendaftaran awam tidak tersedia.')).toBeVisible();
  await page.goto('/login');
  await expect(page.getByRole('status')).toContainText('Newsroom belum diaktifkan');
  await expect(page.getByRole('button', { name: 'Log Masuk' })).toHaveCount(0);
  await expect(page.getByText('Lupa kata laluan?')).toHaveCount(0);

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

test('business directory is public, honest about an empty listing and accepts applications', async ({ page }) => {
  const response = await page.goto('/direktori-perniagaan');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: /Direktori Perniagaan/ })).toBeVisible();
  await expect(page.locator('.business-category-grid button')).toHaveCount(13);
  await expect(page.locator('.business-card')).toHaveCount(0);
  await expect(page.locator('.business-directory-empty')).toContainText('Direktori sedang menerima penyertaan pertama.');
  await expect(page.getByLabel(/Nama perniagaan/)).toBeVisible();
  await expect(page.getByLabel(/WhatsApp perniagaan/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Saya mengesahkan maklumat ini benar/ })).toBeVisible();
  await page.goto('/dunia-perniagaan-digital');
  await expect(page.getByRole('link', { name: /Jelajah direktori/ })).toHaveAttribute('href', '/direktori-perniagaan');
});

test('mobile public pages have no horizontal page overflow and the menu opens', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const route of ['/', '/galeri', '/kalendar', '/kategori/berita-komuniti', '/tentang-kami', '/direktori-perniagaan', '/dunia-perniagaan-digital']) {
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

test('unknown and retracted article URLs show a non-public empty state', async ({ page }) => {
  const response = await page.goto('/berita/bbk-e2e-not-a-published-article');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Laporan ini belum diterbitkan.' })).toBeVisible();
});
test('Buletin Bukit Kepayang publication name stays separate from BBK media identity', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);

  await expect(page).toHaveTitle('Buletin Bukit Kepayang');
  await expect(page.locator('.masthead .wordmark-title')).toHaveText('BULETIN BUKIT KEPAYANG');
  await expect(page.locator('.footer-wordmark')).toContainText('BULETIN');
  await expect(page.locator('.footer-bottom')).toContainText('Buletin Bukit Kepayang');

  // BBK remains the organisation/media identity, not the publication masthead.
  await expect(page.locator('.footer-brandmark-text strong')).toHaveText('BBK');
  await expect(page.locator('.footer-brandmark-text small')).toHaveText('Media Rasmi KRT Taman Bukit Kepayang');
  await expect(page.locator('.footer-bottom')).toContainText('BBK — Media Rasmi KRT Taman Bukit Kepayang');
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'Buletin Bukit Kepayang');

  const manifestResponse = await page.request.get('/brand/site.webmanifest');
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe('Buletin Bukit Kepayang');

  await page.goto('/tentang-kami');
  await expect(page.getByText('Buletin Bukit Kepayang', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('BBK — Media Rasmi KRT Taman Bukit Kepayang', { exact: false }).first()).toBeVisible();
  await expect(page.locator('.brand-masthead-plate')).toContainText('BULETIN');
});
