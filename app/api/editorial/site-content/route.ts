import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import type { Announcement, PublicationSettings } from '@/lib/types';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import { runEditorialRpc } from '@/lib/editorial/rpc';
import { validateSiteContentWrite } from '@/lib/editorial/validation';
import { publicFallbackAnnouncements } from '@/lib/public-fallback';

type SiteContent = { settings: PublicationSettings; announcements: Announcement[] };

export async function GET() {
  try {
    const editor = await getVerifiedEditor();
    const supabase = editor?.supabase ?? await createSupabaseServerClient();
    const relation = editor ? 'editorial_site_content' : 'public_site_content';
    const query = supabase.from(relation).select('payload');
    const { data, error } = editor ? await query.eq('id', 'global').maybeSingle() : await query.maybeSingle();
    if (error || !data?.payload) return NextResponse.json({ error: 'Tetapan penerbitan tidak dapat dimuat.' }, { status: 503 });
    const payload = data.payload as SiteContent;
    if (!editor && payload.announcements.length === 0) {
      // Only use the static notices before the editorial catalogue is first
      // imported. If articles exist but announcements were deliberately
      // cleared, an empty list is authoritative and must stay empty.
      try {
        const admin = createSupabaseAdminClient();
        const { count: sourceArticleCount, error: sourceCountError } = await admin
          .from('editorial_articles')
          .select('id', { count: 'exact', head: true });
        if (!sourceCountError && sourceArticleCount === 0) {
          return NextResponse.json(
            { ...payload, announcements: publicFallbackAnnouncements },
            { headers: { 'Cache-Control': 'no-store' } },
          );
        }
      } catch {
        // Fail closed: never resurrect static notices without a confirmed
        // pre-import state.
      }
    }
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Backend kandungan laman belum dikonfigurasi.' }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('kandungan laman');
  if (auth.response) return auth.response;
  const editor = auth.editor;

  let payload: SiteContent;
  try { payload = await request.json() as SiteContent; }
  catch { return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 }); }
  const validationError = validateSiteContentWrite(payload);
  if (validationError) return NextResponse.json({ error: validationError, code: 'INVALID_INPUT' }, { status: 400 });
  const outcome = await runEditorialRpc(() => editor.supabase.rpc('save_editorial_site_content', { p_payload: payload }));
  if (!outcome.ok || !outcome.data) {
    return NextResponse.json({ error: 'Pangkalan data editorial gagal menyimpan kandungan laman.', code: 'DATABASE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ ...(outcome.data as SiteContent), code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
}
