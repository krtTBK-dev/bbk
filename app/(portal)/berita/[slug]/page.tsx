import type { Metadata } from 'next';
import { ArticleView } from '@/components/article-view';
import type { Article } from '@/lib/types';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { publicFallbackArticles } from '@/lib/public-fallback';

interface PageProps { params: Promise<{ slug: string }> }
export const dynamic = 'force-dynamic';

async function getPublicArticle(slug: string): Promise<Article | null> {
  const fallback = () => publicFallbackArticles.find((article) => article.slug === slug
    && article.status === 'published' && Boolean(article.publishedAt)
    && new Date(article.publishedAt!).getTime() <= Date.now()) ?? null;
  if (!supabaseConfigured()) return fallback();
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('public_editorial_articles')
      .select('id,slug,published_at,payload')
      .eq('slug', slug)
      .maybeSingle();
    // During a backend outage or before the migration is ready, preserve the
    // last released public snapshot. A successful empty query remains authoritative.
    if (error) return fallback();
    if (!data) return null;
    return {
      ...(data.payload as Article),
      id: data.id,
      slug: data.slug,
      status: 'published',
      publishedAt: data.published_at,
    };
  } catch {
    return fallback();
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await getPublicArticle(slug);
  if (!article) return {
    title: 'Laporan Komuniti',
    description: 'Laporan komuniti Berita Bukit Kepayang.',
    robots: { index: false, follow: false },
  };
  return {
    title: article.title,
    description: article.summary,
    alternates: { canonical: `/berita/${article.slug}` },
    openGraph: {
      type: 'article', title: article.title, description: article.summary, url: `/berita/${article.slug}`,
      publishedTime: article.publishedAt, modifiedTime: article.updatedAt, authors: [article.reporterName],
      images: [{ url: article.heroImage, alt: article.title }],
    },
    twitter: { card: 'summary_large_image', title: article.title, description: article.summary, images: [article.heroImage] },
    robots: { index: true, follow: true },
  };
}

export default async function ArticlePage({ params }: PageProps) {
  const { slug } = await params;
  return <ArticleView slug={slug} />;
}
