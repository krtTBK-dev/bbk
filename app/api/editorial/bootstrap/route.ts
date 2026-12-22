import { NextResponse } from 'next/server';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import { supabaseConfigured } from '@/lib/supabase/server';
import { toEditorialArticlePayload } from '@/lib/editorial/article-projection';
import type { Announcement, Article, EditorialReview, MediaAsset, NewsCategory, PublicationSettings } from '@/lib/types';

type SiteContent = { settings: PublicationSettings; announcements: Announcement[] };

export const dynamic = 'force-dynamic';

/**
 * Single authenticated read for the Newsroom initial state.
 * Identity, active editorial role and AAL2/TOTP are verified once, then the
 * editor-scoped records are loaded concurrently with the same Supabase session.
 */
export async function GET() {
  if (!supabaseConfigured()) {
    return NextResponse.json({ error: 'Backend Supabase belum dikonfigurasi.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const editor = await getVerifiedEditor();
    if (!editor) {
      return NextResponse.json({ error: 'Sesi editor yang disahkan dengan MFA diperlukan.' }, {
        status: 403, headers: { 'Cache-Control': 'no-store' },
      });
    }

    const supabase = editor.supabase;
    const [articleResult, contentResult, categoryResult, mediaResult, reviewResult, storageProbe] = await Promise.all([
      supabase.from('editorial_articles')
        .select('id,slug,status,published_at,payload,deleted_at')
        .is('deleted_at', null)
        .order('updated_at', { ascending: false }),
      supabase.from('editorial_site_content')
        .select('payload').eq('id', 'global').maybeSingle(),
      supabase.from('editorial_categories')
        .select('id,name,slug,bureau_id,description,active,sort_order')
        .order('sort_order').order('name'),
      supabase.from('editorial_media')
        .select('payload').is('deleted_at', null)
        .order('created_at', { ascending: false }),
      supabase.from('editorial_reviews')
        .select('payload').order('created_at', { ascending: false }),
      supabase.storage.from('newsroom-media').list('editorial', { limit: 1 }),
    ]);

    if (articleResult.error || !Array.isArray(articleResult.data)
        || contentResult.error || !contentResult.data?.payload
        || categoryResult.error || !Array.isArray(categoryResult.data)
        || mediaResult.error || !Array.isArray(mediaResult.data)
        || reviewResult.error || !Array.isArray(reviewResult.data)) {
      return NextResponse.json({ error: 'Data Newsroom tidak dapat dimuat sepenuhnya daripada Supabase.' }, {
        status: 503, headers: { 'Cache-Control': 'no-store' },
      });
    }

    const siteContent = contentResult.data.payload as SiteContent;
    if (!siteContent.settings || !Array.isArray(siteContent.announcements)) {
      return NextResponse.json({ error: 'Tetapan Newsroom mempunyai struktur data tidak sah.' }, {
        status: 503, headers: { 'Cache-Control': 'no-store' },
      });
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
      articles: articleResult.data.map((row) => toEditorialArticlePayload(row)) as unknown as Article[],
      categories,
      settings: siteContent.settings,
      announcements: siteContent.announcements,
      media: mediaResult.data.map((row) => row.payload) as MediaAsset[],
      reviews: reviewResult.data.map((row) => row.payload) as EditorialReview[],
      storageConfigured: !storageProbe.error,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan Newsroom Supabase tidak tersedia buat sementara.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
