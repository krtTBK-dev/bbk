import type { MetadataRoute } from 'next';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { publicFallbackArticles } from '@/lib/public-fallback';

const siteUrl = 'https://bbk.krtbukitkepayang.workers.dev';
const publicPages = [
  '/',
  '/berita',
  '/arkib',
  '/kategori',
  '/galeri',
  '/laporan-khas',
  '/kalendar',
  '/dunia-perniagaan-digital',
  '/kedai-kepayang',
  '/tentang-kami',
  '/hubungi-editor',
  '/polisi-editorial',
  '/polisi-privasi',
  '/pembetulan-berita',
];

type PublicArticleRow = { slug: string; published_at: string | null };

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = publicPages.map((path) => ({
    url: new URL(path, siteUrl).toString(),
    lastModified: new Date('2026-12-16T00:00:00+08:00'),
    changeFrequency: path === '/' || path === '/berita' ? 'daily' : 'weekly',
    priority: path === '/' ? 1 : path === '/berita' ? 0.9 : 0.6,
  }));

  let articles: Array<{ slug: string; publishedAt: string | null }> = [];
  if (supabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase
        .from('public_editorial_articles')
        .select('slug,published_at')
        .order('published_at', { ascending: false })
        .limit(50000);
      if (!error && data) {
        articles = (data as PublicArticleRow[]).filter((row) => Boolean(row.slug)).map((row) => ({
          slug: row.slug,
          publishedAt: row.published_at,
        }));
      }
    } catch {
      // Keep the sitemap available even if the public content database is temporarily unavailable.
    }
  } else {
    articles = publicFallbackArticles.map((article) => ({
      slug: article.slug,
      publishedAt: article.publishedAt ?? null,
    }));
  }

  const articleUrls: MetadataRoute.Sitemap = articles.map((article) => ({
    url: new URL(`/berita/${encodeURIComponent(article.slug)}`, siteUrl).toString(),
    ...(article.publishedAt && Number.isFinite(Date.parse(article.publishedAt))
      ? { lastModified: new Date(article.publishedAt) }
      : {}),
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  return [...pages, ...articleUrls];
}
