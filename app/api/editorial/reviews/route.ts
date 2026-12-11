import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';

export async function GET() {
  const auth = await requireEditorialApiEditor('sejarah editorial');
  if (auth.response) return auth.response;

  try {
    const { data, error } = await auth.editor.supabase
      .from('editorial_reviews').select('payload').order('created_at', { ascending: false });
    if (error) {
      return NextResponse.json(
        { error: 'Sejarah editorial tidak dapat dimuat.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { reviews: (data ?? []).map((row) => row.payload) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { error: 'Perkhidmatan sejarah editorial tidak tersedia buat sementara.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

// History must only be written in the same transaction as its article via RPC.
export async function POST() {
  const auth = await requireEditorialApiEditor('sejarah editorial');
  if (auth.response) return auth.response;
  return NextResponse.json(
    { error: 'Gunakan operasi simpan artikel atomik.' },
    { status: 405, headers: { 'Cache-Control': 'no-store' } },
  );
}
