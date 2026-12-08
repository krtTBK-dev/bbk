import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CategoryView } from '@/components/category-view';
import { categories } from '@/lib/data';

interface PageProps { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return categories.map((category) => ({ slug: category.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = categories.find((item) => item.slug === slug);
  return { title: category?.name ?? 'Kategori Berita', description: category?.description ?? 'Berita komuniti Bukit Kepayang.' };
}

export default async function CategoryPage({ params }: PageProps) {
  const { slug } = await params;
  if (!categories.some((category) => category.slug === slug)) notFound();
  return <CategoryView slug={slug} />;
}
