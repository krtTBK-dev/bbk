import type { Metadata } from 'next';
import { ArticleView } from '@/components/article-view';
import type { Article } from '@/lib/types';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { publicFallbackArticles } from '@/lib/public-fallback';

interface PageProps { params: Promise<{ slug: string }> }
export const dynamic = 'force-dynamic';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://bbk.krtbukitkepayang.workers.dev';

async function getPublicArticle(slug: string): Promise<Article | null> {
  if (!supabaseConfigured()) return null;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('public_editorial_articles')
      .select('id,slug,published_at,payload')
      .eq('slug', slug)
      .maybeSingle();
    if (error) return null;
    if (!data) return null;
    return {
      ...(data.payload as Article),
      id: data.id,
      slug: data.slug,
      status: 'published',
      publishedAt: data.published_at,
    };
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  // Snapshot metadata is only for the explicitly unconfigured compatibility
  // mode. Once Supabase is configured, missing/unavailable rows stay missing.
  const article = supabaseConfigured()
    ? await getPublicArticle(slug)
    : publicFallbackArticles.find((item) => item.slug === slug) ?? null;
  if (!article) return {
    title: 'Laporan Komuniti',
    description: 'Laporan komuniti Buletin Bukit Kepayang.',
    robots: { index: false, follow: false },
  };
  const imageVersion = encodeURIComponent(article.updatedAt || article.publishedAt || '1');
  const articleImageUrl = new URL(`/api/og-image/${encodeURIComponent(article.slug)}?v=${imageVersion}`, siteUrl).toString();
  return {
    title: article.title,
    description: article.summary,
    alternates: { canonical: `/berita/${article.slug}` },
    openGraph: {
      type: 'article', locale: 'ms_MY', siteName: 'Buletin Bukit Kepayang',
      title: article.title, description: article.summary, url: `/berita/${article.slug}`,
      publishedTime: article.publishedAt, modifiedTime: article.updatedAt, authors: [article.reporterName],
      images: [{ url: articleImageUrl, alt: article.title }],
    },
    twitter: { card: 'summary_large_image', title: article.title, description: article.summary, images: [articleImageUrl] },
    robots: { index: true, follow: true },
  };
}

export default async function ArticlePage({ params }: PageProps) {
  const { slug } = await params;
  return <ArticleView slug={slug} />;
}
