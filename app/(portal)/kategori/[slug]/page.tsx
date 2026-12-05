import type { Metadata } from 'next';
import { CategoryView } from '@/components/category-view';
import { getCategory } from '@/lib/utils';

interface PageProps { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = getCategory(slug);
  return { title: category?.name ?? 'Kategori Berita', description: category?.description ?? 'Berita komuniti Bukit Kepayang.' };
}

export default async function CategoryPage({ params }: PageProps) {
  const { slug } = await params;
  return <CategoryView slug={slug} />;
}
