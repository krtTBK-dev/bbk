import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(['open','reviewing','resolved']);
const EVENTS = new Set(['public_reply','internal_note','status_change']);

export async function GET() {
  const auth = await requireEditorialApiEditor('peti mesej');
  if (auth.response) return auth.response;
  const { data: complaints, error } = await auth.editor.supabase.from('editorial_complaints')
    .select('id,reference_number,name,contact,subject,message,status,created_at,updated_at')
    .order('created_at', { ascending: false }).limit(300);
  if (error) return NextResponse.json({ error: 'Peti mesej tidak dapat dimuat.' }, { status: 503 });
  const ids = (complaints ?? []).map((item) => item.id);
  const communications = ids.length
    ? await auth.editor.supabase.from('editorial_complaint_communications')
        .select('id,complaint_id,event_type,visibility,body,status_from,status_to,actor_role,created_at')
        .in('complaint_id', ids).order('created_at', { ascending: true })
    : { data: [], error: null };
  if (communications.error) return NextResponse.json({ error: 'Sejarah mesej tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({ messages: complaints ?? [], communications: communications.data ?? [] },
    { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('peti mesej');
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'Arahan mesej tidak sah.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  const status = typeof body.status === 'string' ? body.status : '';
  const eventType = typeof body.eventType === 'string' ? body.eventType : '';
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (!UUID.test(id) || !STATUSES.has(status) || !EVENTS.has(eventType) || !note || note.length > 4000) {
    return NextResponse.json({ error: 'Status, jenis tindakan atau catatan tidak sah.' }, { status: 400 });
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc('manage_editorial_complaint', {
    p_complaint_id: id,
    p_status: status,
    p_event_type: eventType,
    p_body: note,
    p_actor_user_id: auth.editor.user.id,
    p_actor_role: auth.editor.role,
  });
  if (error) return NextResponse.json({ error: 'Pangkalan data gagal merekodkan tindakan peti mesej.' }, { status: 503 });
  if (data !== true) return NextResponse.json({ error: 'Mesej tidak ditemui.' }, { status: 404 });
  return NextResponse.json({ code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
}
