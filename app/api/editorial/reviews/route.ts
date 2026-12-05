import { NextResponse } from 'next/server';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import type { EditorialReview } from '@/lib/types';

export async function GET() {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  const { data, error } = await editor.supabase.from('editorial_reviews').select('payload').order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Sejarah editorial tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({ reviews: (data ?? []).map((row) => row.payload) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  let review: EditorialReview;
  try { review = await request.json() as EditorialReview; } catch { return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 }); }
  if (!review?.id || !review.articleId || !review.action || !review.note) return NextResponse.json({ error: 'Rekod sejarah editorial tidak lengkap.' }, { status: 400 });
  const { error } = await editor.supabase.from('editorial_reviews').upsert({ id: review.id, article_id: review.articleId, payload: review }, { onConflict: 'id', ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: 'Sejarah editorial tidak dapat disimpan.' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
