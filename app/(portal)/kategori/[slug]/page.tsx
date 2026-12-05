import type { Metadata } from 'next';
import { CategoryView } from '@/components/category-view';
import { categories as defaultCategories } from '@/lib/data';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import type { NewsCategory } from '@/lib/types';

interface PageProps { params: Promise<{ slug: string }> }
export const dynamic = 'force-dynamic';

async function getCategory(slug: string): Promise<NewsCategory | undefined> {
  if (supabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.from('public_editorial_categories')
        .select('id,name,slug,bureau_id,description,active,sort_order').eq('slug', slug).maybeSingle();
      if (!error && data) {
        return {
          id: data.id, name: data.name, slug: data.slug, description: data.description,
          bureauId: data.bureau_id ?? undefined, active: data.active, sortOrder: data.sort_order,
        };
      }
      if (!error && !data) return defaultCategories.find((category) => category.slug === slug);
    } catch {
      // Metadata can still use the built-in taxonomy while the public page
      // reports backend availability and does not substitute sample articles.
    }
  }
  return defaultCategories.find((category) => category.slug === slug);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategory(slug);
  return { title: category?.name ?? 'Kategori Berita', description: category?.description ?? 'Berita komuniti Bukit Kepayang.' };
}

export default async function CategoryPage({ params }: PageProps) {
  const { slug } = await params;
  return <CategoryView slug={slug} />;
}
