import type { MetadataRoute } from 'next';
import { createClient } from '@supabase/supabase-js';
import { publicFallbackArticles } from '@/lib/public-fallback';

const siteUrl = 'https://bbk.krtbukitkepayang.workers.dev';
const publicPages = [
  '/',
  '/arkib',
  '/galeri',
  '/laporan-khas',
  '/kalendar',
  '/dunia-perniagaan-digital',
  '/direktori-perniagaan',
  '/kedai-kepayang',
  '/tentang-kami',
  '/hubungi-editor',
  '/polisi-editorial',
  '/polisi-privasi',
  '/pembetulan-berita',
];

type PublicArticleRow = { slug: string; published_at: string | null };

// Refresh the sitemap hourly; the endpoint remains publicly readable without a visitor session.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = publicPages.map((path) => ({
    url: new URL(path, siteUrl).toString(),
    lastModified: new Date('2026-12-16T00:00:00+08:00'),
    changeFrequency: path === '/' ? 'daily' : 'weekly',
    priority: path === '/' ? 1 : 0.6,
  }));

  let articles: Array<{ slug: string; publishedAt: string | null }> = publicFallbackArticles.map((article) => ({
    slug: article.slug,
    publishedAt: article.publishedAt ?? null,
  }));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key) {
    try {
      // Use the public anon client, not the cookie-bound SSR client: sitemap crawlers have no user session.
      const supabase = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data, error } = await supabase
        .from('public_editorial_articles')
        .select('slug,published_at')
        .order('published_at', { ascending: false })
        .limit(50000);

      if (!error && data) {
        articles = (data as PublicArticleRow[])
          .filter((row) => Boolean(row.slug))
          .map((row) => ({ slug: row.slug, publishedAt: row.published_at }));
      }
    } catch {
      // Keep a valid sitemap available from the public fallback snapshot if Supabase is unavailable.
    }
  }

  const articleUrls: MetadataRoute.Sitemap = articles.map((article) => ({
    url: new URL(`/berita/${encodeURIComponent(article.slug)}`, siteUrl).toString(),
    ...(article.publishedAt && Number.isFinite(Date.parse(article.publishedAt))
      ? { lastModified: new Date(article.publishedAt) }
      : {}),
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  let businessUrls: MetadataRoute.Sitemap = [];
  if (url && key) {
    try {
      const supabase = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data, error } = await supabase
        .from('businesses')
        .select('slug,updated_at')
        .order('updated_at', { ascending: false })
        .limit(50000);
      if (!error && data) {
        businessUrls = data.filter((row) => Boolean(row.slug)).map((row) => ({
          url: new URL(`/direktori-perniagaan/${encodeURIComponent(row.slug)}`, siteUrl).toString(),
          ...(row.updated_at && Number.isFinite(Date.parse(row.updated_at))
            ? { lastModified: new Date(row.updated_at) }
            : {}),
          changeFrequency: 'monthly',
          priority: 0.55,
        }));
      }
    } catch {
      // Directory profile URLs are supplemental; keep the core sitemap available.
    }
  }

  return [...pages, ...articleUrls, ...businessUrls];
}
