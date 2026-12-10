import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACCESS_CODE = /^[A-Za-z0-9_-]{40,64}$/;
const REFERENCE = /^BBK-[0-9]{4}-[0-9]{8}$/;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const noStore = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };

function field(value: unknown, max: number) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max && !CONTROL.test(value)
    ? value.trim() : null;
}
function hashCode(code: string) { return createHash('sha256').update(code).digest('hex'); }
function jsonError(message: string, status: number) { return NextResponse.json({ error: message }, { status, headers: noStore }); }

/** Editor inbox: service credentials remain server-only; the route requires a verified editor role. */
export async function GET() {
  if (!editorialRbacV2Enabled()) return jsonError('Peti aduan belum diaktifkan.', 503);
  const auth = await requireEditorialApiEditor('aduan');
  if (auth.response) return auth.response;
  try {
    const admin = createSupabaseAdminClient();
    const [{ data, error }, countResult] = await Promise.all([
      admin.from('editorial_complaints').select('id,reference_number,name,contact,subject,message,status,created_at,updated_at')
        .order('created_at', { ascending: false }).limit(100),
      admin.from('editorial_complaints').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    ]);
    if (error || countResult.error || countResult.count == null) return jsonError('Aduan tidak dapat dimuatkan buat masa ini.', 503);
    const ids = (data ?? []).map((item) => item.id);
    const { data: communications, error: communicationError } = ids.length
      ? await admin.from('editorial_complaint_communications')
        .select('id,complaint_id,event_type,visibility,body,status_from,status_to,actor_role,created_at')
        .in('complaint_id', ids).order('created_at', { ascending: true })
      : { data: [], error: null };
    if (communicationError) return jsonError('Sejarah komunikasi aduan tidak dapat dimuatkan.', 503);
    return NextResponse.json({ complaints: data ?? [], communications: communications ?? [], newCount: countResult.count }, { headers: noStore });
  } catch {
    return jsonError('Perkhidmatan aduan tidak tersedia buat masa ini.', 503);
  }
}

export async function POST(request: Request) {
  if (!editorialRbacV2Enabled()) return jsonError('Saluran aduan belum diaktifkan.', 503);
  if (!isSameOriginMutation(request)) return jsonError('Permintaan silang-origin ditolak.', 403);
  let input: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 10_000) return jsonError('Permintaan melebihi had saiz.', 413);
    input = JSON.parse(text) as Record<string, unknown>;
  } catch { return jsonError('Borang tidak sah.', 400); }
  if (!input || Array.isArray(input) || typeof input !== 'object') return jsonError('Borang tidak sah.', 400);

  if (input.action === 'lookup') {
    const reference = typeof input.referenceNumber === 'string' ? input.referenceNumber.trim().toUpperCase() : '';
    const accessCode = typeof input.accessCode === 'string' ? input.accessCode.trim() : '';
    if (!REFERENCE.test(reference) || !ACCESS_CODE.test(accessCode)) return jsonError('Nombor rujukan atau kod akses tidak sah.', 404);
    try {
      const admin = createSupabaseAdminClient();
      const { data: complaint, error } = await admin.from('editorial_complaints')
        .select('id,reference_number,subject,status,created_at,updated_at')
        .eq('reference_number', reference).eq('access_code_hash', hashCode(accessCode)).maybeSingle();
      if (error || !complaint) return jsonError('Aduan tidak ditemui. Semak nombor rujukan dan kod akses anda.', 404);
      const { data: communications, error: communicationError } = await admin.from('editorial_complaint_communications')
        .select('event_type,body,status_from,status_to,created_at')
        .eq('complaint_id', complaint.id).eq('visibility', 'public').order('created_at', { ascending: true });
      if (communicationError) return jsonError('Sejarah aduan tidak tersedia buat masa ini.', 503);
      const { id: _privateId, ...publicComplaint } = complaint;
      return NextResponse.json({ complaint: publicComplaint, communications: communications ?? [] }, { headers: noStore });
    } catch {
      return jsonError('Perkhidmatan semakan aduan tidak tersedia buat masa ini.', 503);
    }
  }

  if (input.action === 'manage') {
    const auth = await requireEditorialApiEditor('aduan');
    if (auth.response) return auth.response;
    const complaintId = typeof input.complaintId === 'string' && UUID.test(input.complaintId) ? input.complaintId : null;
    const eventType = input.eventType;
    const nextStatus = input.status;
    const message = field(input.message, 4000);
    if (!complaintId || !message || !['public_reply', 'internal_note', 'status_change'].includes(String(eventType))
      || !['open', 'reviewing', 'resolved'].includes(String(nextStatus))) {
      return jsonError('Tindakan aduan tidak sah.', 400);
    }
    try {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.rpc('manage_editorial_complaint', {
        p_complaint_id: complaintId,
        p_status: nextStatus,
        p_event_type: eventType,
        p_body: message,
        p_actor_user_id: auth.editor.user.id,
        p_actor_role: auth.editor.role,
      });
      if (error) return jsonError('Aduan tidak dapat dikemas kini; perubahan belum disahkan.', 503);
      if (data !== true) return jsonError('Aduan tidak ditemui.', 404);
      return NextResponse.json({ ok: true }, { headers: noStore });
    } catch {
      return jsonError('Perkhidmatan aduan tidak tersedia buat masa ini.', 503);
    }
  }

  // Honeypot submissions are silently discarded without revealing the filter.
  if (typeof input.website === 'string' && input.website.trim()) {
    return NextResponse.json({ accepted: true }, { status: 202, headers: noStore });
  }
  const submissionKey = typeof input.submissionKey === 'string' ? input.submissionKey : '';
  const accessCode = typeof input.accessCode === 'string' ? input.accessCode.trim() : '';
  const name = field(input.name, 100);
  const contact = field(input.contact, 120);
  const subject = field(input.subject, 160);
  const message = field(input.message, 3000);
  if (!UUID.test(submissionKey) || !ACCESS_CODE.test(accessCode) || !name || !contact || !subject || !message) {
    return jsonError('Sila semak nama, hubungan, perkara dan butiran aduan.', 400);
  }
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from('editorial_complaints').insert({
      submission_key: submissionKey,
      reference_number: '',
      access_code_hash: hashCode(accessCode),
      name, contact, subject, message,
    }).select('id,reference_number').single();
    if (error?.code === '23505') {
      const { data: existing, error: lookupError } = await admin.from('editorial_complaints')
        .select('reference_number,access_code_hash').eq('submission_key', submissionKey).maybeSingle();
      if (lookupError || !existing || existing.access_code_hash !== hashCode(accessCode)) {
        return jsonError('Aduan telah diterima sebelum ini. Gunakan kod akses asal untuk menyemaknya.', 409);
      }
      return NextResponse.json({ accepted: true, referenceNumber: existing.reference_number, accessCode }, { headers: noStore });
    }
    if (error || !data) return jsonError('Aduan tidak dapat disimpan. Tiada dakwaan bahawa ia telah diterima.', 503);
    return NextResponse.json({ accepted: true, referenceNumber: data.reference_number, accessCode }, { status: 201, headers: noStore });
  } catch {
    return jsonError('Aduan tidak dapat disimpan buat masa ini. Cuba lagi sebentar.', 503);
  }
}
