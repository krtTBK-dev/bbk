import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSameOriginMutation } from '@/lib/security/request-origin';

async function activeJournalist() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !user.email_confirmed_at) {
    return { response: NextResponse.json({ error: 'Sesi Wartawan yang disahkan diperlukan.' }, { status: 401 }) };
  }
  const { data: role, error: roleError } = await supabase.from('editorial_roles')
    .select('role,status').eq('user_id', user.id).maybeSingle();
  if (roleError) return { response: NextResponse.json({ error: 'Status akaun tidak dapat disahkan.' }, { status: 503 }) };
  if (role?.role !== 'journalist' || role.status !== 'active') {
    return { response: NextResponse.json({ error: 'Akses Wartawan aktif diperlukan.' }, { status: 403 }) };
  }
  return { supabase, user };
}

/** RLS restricts the list to assignments belonging to the current active journalist. */
export async function GET() {
  try {
    const auth = await activeJournalist();
    if ('response' in auth) return auth.response;
    const { data, error } = await auth.supabase.from('editorial_assignments')
      .select('id,payload,created_at,updated_at')
      .eq('assigned_to', auth.user.id)
      .order('created_at', { ascending: false }).limit(200);
    if (error) return NextResponse.json({ error: 'Tugasan liputan tidak dapat dimuat.' }, { status: 503 });
    return NextResponse.json({ assignments: (data ?? []).map((row) => row.payload) },
      { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan tugasan Wartawan tidak tersedia.' }, { status: 503 });
  }
}

/** A journalist can mark an assigned item in coverage or submitted, never approve/publish it. */
export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  let input: unknown;
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: 'JSON tugasan tidak sah.' }, { status: 400 }); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ error: 'Objek tugasan diperlukan.' }, { status: 400 });
  }
  const body = input as Record<string, unknown>;
  const id = typeof body.id === 'string' ? body.id : '';
  const status = typeof body.status === 'string' ? body.status : '';
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(id) || !['in_coverage','submitted'].includes(status)) {
    return NextResponse.json({ error: 'ID atau status tugasan tidak sah.' }, { status: 400 });
  }
  try {
    const auth = await activeJournalist();
    if ('response' in auth) return auth.response;
    const { data, error } = await auth.supabase.rpc('bbk_update_assigned_assignment', {
      p_assignment_id: id,
      p_status: status,
    });
    if (error) {
      const code = error.code === '42501' ? 403 : error.code === '22023' ? 400 : 503;
      return NextResponse.json({ error: code === 503 ? 'Pangkalan data gagal mengemas kini tugasan.' : error.message }, { status: code });
    }
    if (data !== true) return NextResponse.json({ error: 'Tugasan tidak ditemui atau bukan milik akaun ini.' }, { status: 404 });
    return NextResponse.json({ code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan tugasan Wartawan tidak tersedia.' }, { status: 503 });
  }
}
