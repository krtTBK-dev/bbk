import { NextResponse } from 'next/server';
import { getVerifiedEditor } from '@/lib/supabase/editor';

export async function GET() {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  const { data, error } = await editor.supabase.from('editorial_reviews').select('payload').order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Sejarah editorial tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({ reviews: (data ?? []).map((row) => row.payload) }, { headers: { 'Cache-Control': 'no-store' } });
}

// History must only be written in the same transaction as its article via RPC.
export async function POST() {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  return NextResponse.json({ error: 'Gunakan operasi simpan artikel atomik.' }, { status: 405 });
}
