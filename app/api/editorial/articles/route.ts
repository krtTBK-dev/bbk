import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import type { Article, EditorialReview } from '@/lib/types';
import { validateArticleWrite } from '@/lib/editorial/validation';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const publicColumns = 'id,slug,published_at,payload';
const editorColumns = 'id,slug,status,published_at,payload,deleted_at';

export async function GET() {
  try {
    const editor = await getVerifiedEditor();
    const supabase = editor?.supabase ?? await createSupabaseServerClient();
    const query = editor
      ? supabase.from('editorial_articles').select(editorColumns).is('deleted_at', null).order('updated_at', { ascending: false })
      : supabase.from('public_editorial_articles').select(publicColumns).order('published_at', { ascending: false });
    const { data, error } = await query;
    if (error) return NextResponse.json({ error: 'Tidak dapat memuat kandungan editorial.' }, { status: 503 });
    const articles = (data ?? []).map((row: any) => ({ ...row.payload, id: row.id, slug: row.slug, status: row.status ?? 'published', publishedAt: row.published_at }));
    return NextResponse.json({ articles, source: editor ? 'supabase-editorial' : 'supabase-public' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Supabase belum dikonfigurasi.' }, { status: 503 });
  }
}

/** Article and immutable review row are committed by one PostgreSQL RPC statement. */
export async function PUT(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('artikel');
  if (auth.response) return auth.response;
  const editor = auth.editor;

  let input: { article: Article; review: EditorialReview };
  try { input = await request.json() as typeof input; }
  catch { return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 }); }

  const { article, review } = input ?? {};
  if (JSON.stringify(input).length > 1_000_000) return NextResponse.json({ error: 'Artikel dan semakan melebihi had saiz 1 MB.' }, { status: 413 });
  const validationError = validateArticleWrite(article, review);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });

  try {
    const { data, error } = await editor.supabase.rpc('save_editorial_change', {
      p_article: article,
      p_review: review,
    });
    if (error || !data) {
      return NextResponse.json({ error: 'Artikel dan sejarah semakan tidak disimpan. Tiada perubahan separa diterima.' }, { status: 400 });
    }
    return NextResponse.json({ article: data as Article }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Pangkalan data editorial tidak tersedia; tiada perubahan disahkan.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

/** Soft-delete hides the article but preserves its row and immutable audit event. */
export async function DELETE(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('artikel');
  if (auth.response) return auth.response;
  const editor = auth.editor;
  let input: { id?: unknown; note?: unknown };
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 }); }
  if (typeof input?.id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(input.id)
      || typeof input.note !== 'string' || !input.note.trim() || input.note.length > 1000) {
    return NextResponse.json({ error: 'ID dan alasan pemadaman diperlukan.' }, { status: 400 });
  }
  try {
    const { data, error } = await editor.supabase.rpc('delete_editorial_article', {
      p_article_id: input.id.trim(),
      p_note: input.note.trim(),
    });
    if (error || data !== true) {
      return NextResponse.json({ error: 'Artikel tidak dipadam. Semak ID dan sejarah editorial.' }, { status: 400 });
    }
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Pangkalan data editorial tidak tersedia; pemadaman tidak disahkan.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
