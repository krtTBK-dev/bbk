import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import type { Article } from '@/lib/types';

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

export async function PUT(request: Request) {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  let article: Article;
  try { article = await request.json() as Article; } catch { return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 }); }
  if (!article || typeof article.id !== 'string' || !article.id || typeof article.title !== 'string' || !article.title.trim() || typeof article.slug !== 'string' || !article.slug.trim()) {
    return NextResponse.json({ error: 'ID, tajuk dan slug artikel diperlukan.' }, { status: 400 });
  }
  if (JSON.stringify(article).length > 1_000_000) return NextResponse.json({ error: 'Artikel melebihi had saiz 1 MB.' }, { status: 413 });
  const status = article.status;
  if (!['draft','in_coverage','submitted','pending_review','revision','approved','scheduled','published','archived','retracted'].includes(status)) return NextResponse.json({ error: 'Status artikel tidak sah.' }, { status: 400 });
  const publishedAt = status === 'published' ? (article.publishedAt || new Date().toISOString()) : article.publishedAt ?? null;
  const saved = { ...article, publishedAt, updatedAt: new Date().toISOString() };
  const { error } = await editor.supabase.from('editorial_articles').upsert({ id: saved.id, slug: saved.slug, status, published_at: publishedAt, payload: saved, deleted_at: null, updated_at: saved.updatedAt }, { onConflict: 'id' });
  if (error) return NextResponse.json({ error: 'Artikel tidak dapat disimpan. Semak status, slug dan migration.' }, { status: 400 });
  return NextResponse.json({ article: saved });
}

export async function DELETE(request: Request) {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  const { id } = await request.json().catch(() => ({ id: '' }));
  if (typeof id !== 'string' || !id) return NextResponse.json({ error: 'ID artikel diperlukan.' }, { status: 400 });
  const { data: existing, error: readError } = await editor.supabase.from('editorial_articles').select('id').eq('id', id).maybeSingle();
  if (readError) return NextResponse.json({ error: 'Rekod artikel tidak dapat disahkan.' }, { status: 503 });
  if (!existing) return NextResponse.json({ error: 'Artikel tidak ditemui.' }, { status: 404 });
  const { error } = await editor.supabase.from('editorial_articles').update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', id);
  if (error) return NextResponse.json({ error: 'Artikel tidak dapat diarkibkan.' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
