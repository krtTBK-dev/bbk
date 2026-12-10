import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import type { Article, EditorialReview } from '@/lib/types';
import { validateArticleWrite } from '@/lib/editorial/validation';
import { runEditorialRpc } from '@/lib/editorial/rpc';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import { publicFallbackArticles } from '@/lib/public-fallback';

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
    if (!editor && (data ?? []).length === 0) {
      // Snapshot fallback is only an initial-onboarding bridge. Once any source
      // article exists, an empty public projection is authoritative: do not
      // resurrect a withdrawn/retracted catalogue from the static snapshot.
      try {
        const admin = createSupabaseAdminClient();
        const { count: sourceArticleCount, error: sourceCountError } = await admin
          .from('editorial_articles')
          .select('id', { count: 'exact', head: true });
        if (!sourceCountError && sourceArticleCount === 0) {
          return NextResponse.json(
            { articles: publicFallbackArticles, source: 'public-snapshot-fallback' },
            { headers: { 'Cache-Control': 'no-store' } },
          );
        }
      } catch {
        // Fail closed: without an authoritative source count, never republish
        // the static snapshot merely because the public projection is empty.
      }
    }
    const articles = (data ?? []).map((row: any) => {
      const article: Record<string, unknown> = {
        ...row.payload,
        id: row.id,
        slug: row.slug,
        status: row.status ?? 'published',
      };
      // Postgres NULL means an optional publication date has not been set.
      // Keep the JSON/TypeScript contract consistent by omitting the property.
      if (row.published_at) article.publishedAt = row.published_at;
      else delete article.publishedAt;
      return article;
    });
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
  catch { return NextResponse.json({ error: 'JSON tidak sah.', code: 'INVALID_INPUT' }, { status: 400 }); }

  const { article, review } = input ?? {};
  if (JSON.stringify(input).length > 1_000_000) return NextResponse.json({ error: 'Artikel dan semakan melebihi had saiz 1 MB.', code: 'INVALID_INPUT' }, { status: 413 });

  // A missing optional publication timestamp may arrive from JSON/Postgres as
  // null. Normalize those three nullable date fields to omission before
  // validation and persistence; required article dates remain strict.
  const normalizedArticle = article && typeof article === 'object'
    ? { ...article } as Article
    : article;
  if (normalizedArticle && typeof normalizedArticle === 'object') {
    for (const field of ['publishedAt', 'scheduledAt', 'correctedAt'] as const) {
      if ((normalizedArticle as unknown as Record<string, unknown>)[field] === null) {
        delete (normalizedArticle as unknown as Record<string, unknown>)[field];
      }
    }
  }
  const validationError = validateArticleWrite(normalizedArticle, review);
  if (validationError) return NextResponse.json({ error: validationError, code: 'INVALID_INPUT' }, { status: 400 });

  const outcome = await runEditorialRpc(() => editor.supabase.rpc('save_editorial_change', {
    p_article: normalizedArticle,
    p_review: review,
  }));
  if (!outcome.ok || !outcome.data) {
    return NextResponse.json({ error: 'Pangkalan data editorial gagal menyimpan artikel dan semakan; tiada perubahan disahkan.', code: 'DATABASE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ article: outcome.data as Article, code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Soft-delete hides the article but preserves its row and immutable audit event. */
export async function DELETE(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('artikel');
  if (auth.response) return auth.response;
  const editor = auth.editor;
  let input: { id?: unknown; note?: unknown };
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: 'JSON tidak sah.', code: 'INVALID_INPUT' }, { status: 400 }); }
  if (typeof input?.id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(input.id)
      || typeof input.note !== 'string' || !input.note.trim() || input.note.length > 1000) {
    return NextResponse.json({ error: 'ID dan alasan pemadaman diperlukan.', code: 'INVALID_INPUT' }, { status: 400 });
  }
  const articleId = input.id.trim();
  const note = input.note.trim();
  const outcome = await runEditorialRpc(() => editor.supabase.rpc('delete_editorial_article', {
    p_article_id: articleId,
    p_note: note,
  }));
  if (!outcome.ok) {
    return NextResponse.json({ error: 'Pangkalan data editorial gagal memadam artikel; tiada perubahan disahkan.', code: 'DATABASE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (outcome.data !== true) {
    return NextResponse.json({ error: 'Artikel tidak ditemui atau tidak boleh dipadam.', code: 'NOT_FOUND' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ ok: true, code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
}
