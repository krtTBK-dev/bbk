import { NextResponse } from 'next/server';
import { getVerifiedEditor } from './editor';
import { supabaseConfigured } from './server';

type EditorSession = NonNullable<Awaited<ReturnType<typeof getVerifiedEditor>>>;

type EditorApiResult =
  | { editor: EditorSession; response?: never }
  | { editor?: never; response: NextResponse };

/** One fail-closed response path for every authenticated editorial API. */
export async function requireEditorialApiEditor(resource: string): Promise<EditorApiResult> {
  if (!supabaseConfigured()) {
    return {
      response: NextResponse.json(
        { error: `Backend Supabase belum dikonfigurasi; API ${resource} belum tersedia.` },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  try {
    const editor = await getVerifiedEditor();
    if (!editor) {
      return {
        response: NextResponse.json(
          { error: 'Akses editor editorial yang aktif diperlukan.' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } },
        ),
      };
    }
    return { editor };
  } catch {
    return {
      response: NextResponse.json(
        { error: `Perkhidmatan Supabase untuk API ${resource} tidak tersedia buat sementara.` },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }
}
