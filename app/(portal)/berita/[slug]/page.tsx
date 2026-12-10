import type { Metadata } from 'next';
import { ArticleView } from '@/components/article-view';
import type { Article } from '@/lib/types';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { publicFallbackArticles } from '@/lib/public-fallback';

interface PageProps { params: Promise<{ slug: string }> }
export const dynamic = 'force-dynamic';

type PublicArticleLookup = { article: Article | null; definitive: boolean };

async function getPublicArticle(slug: string): Promise<PublicArticleLookup> {
  if (!supabaseConfigured()) {
    return { article: publicFallbackArticles.find((item) => item.slug === slug) ?? null, definitive: true };
  }
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('public_editorial_articles')
      .select('id,slug,published_at,payload')
      .eq('slug', slug)
      .maybeSingle();
    if (error) return { article: null, definitive: false };
    if (data) {
      return {
        article: {
          ...(data.payload as Article),
          id: data.id,
          slug: data.slug,
          status: 'published',
          publishedAt: data.published_at,
        },
        definitive: true,
      };
    }

    // No public row is definitive only after the editorial catalogue exists.
    // Before first import, the reviewed snapshot remains the onboarding source.
    const admin = createSupabaseAdminClient();
    const { count, error: countError } = await admin
      .from('editorial_articles')
      .select('id', { count: 'exact', head: true });
    if (countError) return { article: null, definitive: false };
    if (count === 0) {
      return { article: publicFallbackArticles.find((item) => item.slug === slug) ?? null, definitive: true };
    }
    return { article: null, definitive: true };
  } catch {
    return { article: null, definitive: false };
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  // Snapshot metadata is only for the explicitly unconfigured compatibility
  // mode. Once Supabase is configured, missing/unavailable rows stay missing.
  const lookup = await getPublicArticle(slug);
  const article = lookup.article;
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
  const lookup = await getPublicArticle(slug);
  return <ArticleView slug={slug} initialArticle={lookup.article} initialResolved={lookup.definitive} />;
}
