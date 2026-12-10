import { NextResponse } from 'next/server';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function rpcStatus(code?: string) {
  if (code === '42501') return 403;
  if (code === '22023') return 400;
  if (code === '55000' || code === '54000' || code === '23505') return 409;
  return 503;
}

export async function GET() {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const auth = await requireEditorialApiEditor('akaun editorial');
  if (auth.response) return auth.response;
  const { supabase } = auth.editor;
  const [roles, profiles, invitations] = await Promise.all([
    supabase.from('editorial_roles').select('user_id,role,status,granted_at').order('role'),
    supabase.from('editorial_profiles').select('user_id,full_name'),
    supabase.from('editorial_invitations').select('id,email,target_role,status,created_at,expires_at').order('created_at', { ascending: false }).limit(100),
  ]);
  if (roles.error || profiles.error || invitations.error) return NextResponse.json({ error: 'Tidak dapat memuat akaun editorial.' }, { status: 503 });
  return NextResponse.json({ roles: roles.data ?? [], profiles: profiles.data ?? [], invitations: invitations.data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Database RPC guards remain authoritative; this route only validates input and maps operations. */
export async function POST(request: Request) {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('akaun editorial');
  if (auth.response) return auth.response;
  let input: unknown;
  try {
    const text = await request.text();
    if (text.length > 10_000) return NextResponse.json({ error: 'Permintaan terlalu besar.' }, { status: 413 });
    input = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return NextResponse.json({ error: 'Objek tindakan diperlukan.' }, { status: 400 });
  const body = input as Record<string, unknown>;
  const supabase = auth.editor.supabase;
  let rpc: string;
  let args: Record<string, unknown>;
  if (body.action === 'invite' && typeof body.email === 'string' && EMAIL.test(body.email.trim()) && body.email.length <= 254) {
    if (body.targetRole === 'journalist') {
      rpc = 'bbk_invite_journalist';
      args = { p_email: body.email.trim().toLowerCase() };
    } else if (body.targetRole === 'assistant_chief_editor') {
      if (auth.editor.role !== 'chief_editor') return NextResponse.json({ error: 'Hanya Ketua Editor boleh menjemput Penolong Ketua.' }, { status: 403 });
      rpc = 'bbk_invite_assistant_chief';
      args = { p_email: body.email.trim().toLowerCase() };
    } else return NextResponse.json({ error: 'Role jemputan tidak dibenarkan.' }, { status: 400 });
  } else if (body.action === 'approve_journalist' && typeof body.userId === 'string' && UUID.test(body.userId)) {
    rpc = 'bbk_approve_journalist';
    args = { p_user_id: body.userId };
  } else if (body.action === 'reject_journalist' && typeof body.userId === 'string' && UUID.test(body.userId)
      && typeof body.note === 'string' && body.note.trim() && body.note.length <= 1000) {
    rpc = 'bbk_reject_journalist';
    args = { p_user_id: body.userId, p_note: body.note.trim() };
  } else if ((body.action === 'suspend_journalist' || body.action === 'reactivate_journalist' || body.action === 'terminate_journalist')
      && typeof body.userId === 'string' && UUID.test(body.userId)
      && typeof body.note === 'string' && body.note.trim() && body.note.length <= 1000) {
    rpc = 'bbk_set_journalist_status';
    const status = body.action === 'suspend_journalist' ? 'suspended'
      : body.action === 'reactivate_journalist' ? 'active' : 'terminated';
    args = { p_user_id: body.userId, p_status: status, p_note: body.note.trim() };
  } else if ((body.action === 'suspend_assistant' || body.action === 'reactivate_assistant')
      && typeof body.userId === 'string' && UUID.test(body.userId)
      && typeof body.note === 'string' && body.note.trim() && body.note.length <= 1000) {
    if (auth.editor.role !== 'chief_editor') return NextResponse.json({ error: 'Hanya Ketua Editor boleh mengubah status Penolong Ketua.' }, { status: 403 });
    rpc = 'bbk_set_assistant_chief_status';
    args = { p_user_id: body.userId, p_status: body.action === 'suspend_assistant' ? 'suspended' : 'active', p_note: body.note.trim() };
  } else if (body.action === 'dismiss_assistant' && typeof body.userId === 'string' && UUID.test(body.userId)
      && typeof body.note === 'string' && body.note.trim() && body.note.length <= 1000) {
    if (auth.editor.role !== 'chief_editor') return NextResponse.json({ error: 'Hanya Ketua Editor boleh menamatkan Penolong Ketua.' }, { status: 403 });
    rpc = 'bbk_dismiss_assistant_chief';
    args = { p_user_id: body.userId, p_note: body.note.trim() };
  } else if (body.action === 'resign_chief' && typeof body.note === 'string' && body.note.trim() && body.note.length <= 1000) {
    if (auth.editor.role !== 'chief_editor') return NextResponse.json({ error: 'Hanya Ketua Editor boleh memulakan succession.' }, { status: 403 });
    rpc = 'bbk_resign_chief_editor';
    args = { p_note: body.note.trim() };
  } else {
    return NextResponse.json({ error: 'Tindakan atau parameter tidak sah.' }, { status: 400 });
  }
  const { data, error } = await supabase.rpc(rpc, args as never);
  if (error) return NextResponse.json({ error: rpcStatus(error.code) === 503 ? 'Pangkalan data tidak dapat mengesahkan tindakan.' : error.message }, { status: rpcStatus(error.code), headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json({ result: data }, { headers: { 'Cache-Control': 'no-store' } });
}
