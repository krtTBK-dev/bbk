import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArticleView } from '@/components/article-view';
import { publicFallbackArticles } from '@/lib/public-fallback';

interface PageProps { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return publicFallbackArticles.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = publicFallbackArticles.find((item) => item.slug === slug);
  if (!article) return { title: 'Laporan Komuniti', robots: { index: false, follow: false } };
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
  if (!publicFallbackArticles.some((article) => article.slug === slug)) notFound();
  return <ArticleView slug={slug} />;
}
