import { NextResponse } from 'next/server';
import { createSupabasePublicClient } from '@/lib/supabase/public';
import { toEditorialArticlePayload } from '@/lib/editorial/article-projection';
import type { Announcement, NewsCategory, PublicationSettings } from '@/lib/types';

type PublicSiteContent = {
  settings: PublicationSettings;
  announcements: Announcement[];
};

export const dynamic = 'force-dynamic';

/**
 * Reader-only bootstrap payload. Every query is restricted to the sanitized
 * public projection views; drafts, review history and private editor records
 * are never queried by this endpoint.
 */
export async function GET() {
  try {
    const supabase = createSupabasePublicClient();
    const [articleResult, categoryResult, contentResult] = await Promise.all([
      supabase.from('public_editorial_articles')
        .select('id,slug,published_at,payload')
        .order('published_at', { ascending: false }),
      supabase.from('public_editorial_categories')
        .select('id,name,slug,bureau_id,description,active,sort_order')
        .order('sort_order')
        .order('name'),
      supabase.from('public_site_content').select('payload').maybeSingle(),
    ]);

    if (articleResult.error || !Array.isArray(articleResult.data)
        || categoryResult.error || !Array.isArray(categoryResult.data)
        || contentResult.error || !contentResult.data?.payload) {
      return NextResponse.json(
        { error: 'Kandungan awam portal tidak dapat dimuat.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const content = contentResult.data.payload as PublicSiteContent;
    if (!content.settings || !Array.isArray(content.announcements)) {
      return NextResponse.json(
        { error: 'Struktur kandungan awam tidak sah.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const categories: NewsCategory[] = categoryResult.data.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      slug: String(row.slug),
      description: String(row.description ?? ''),
      bureauId: typeof row.bureau_id === 'string' ? row.bureau_id : undefined,
      active: row.active === true,
      sortOrder: Number(row.sort_order ?? 0),
    }));

    return NextResponse.json({
      articles: articleResult.data.map((row) => toEditorialArticlePayload(row)),
      categories,
      settings: content.settings,
      announcements: content.announcements,
    }, {
      headers: { 'Cache-Control': 'public, max-age=30, s-maxage=30, stale-while-revalidate=60' },
    });
  } catch {
    return NextResponse.json(
      { error: 'Perkhidmatan kandungan awam tidak tersedia buat sementara.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
