import type { Metadata } from 'next';
import { ArticleView } from '@/components/article-view';
import { seedArticles } from '@/lib/data';

interface PageProps { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return seedArticles.filter((article) => article.status === 'published').map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = seedArticles.find((item) => item.slug === slug && item.status === 'published');
  if (!article) return { title: 'Laporan Komuniti', description: 'Laporan komuniti Berita Bukit Kepayang.', robots: { index: false, follow: false } };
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
    robots: { index: false, follow: false },
  };
}

export default async function ArticlePage({ params }: PageProps) {
  const { slug } = await params;
  return <ArticleView slug={slug} />;
}
