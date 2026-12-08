import { NextResponse } from 'next/server';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Invitation metadata only supplies an opaque lookup id; the DB verifies its email, role and state. */
export async function GET() {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!supabaseConfigured()) return NextResponse.json({ error: 'Supabase belum dikonfigurasi.' }, { status: 503 });
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user || !user.email_confirmed_at) return NextResponse.json({ error: 'Sesi jemputan yang disahkan diperlukan.' }, { status: 401 });
    const invitationId = user.user_metadata?.bbk_invitation_id;
    if (typeof invitationId !== 'string' || !UUID.test(invitationId)) return NextResponse.json({ error: 'ID jemputan tidak ditemui.' }, { status: 404 });
    return NextResponse.json({ invitationId }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan Auth tidak tersedia.' }, { status: 503 });
  }
}

/** No role/user id is accepted from the browser. The RPC derives both from DB invitation + auth.uid(). */
export async function POST(request: Request) {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  if (!supabaseConfigured()) return NextResponse.json({ error: 'Supabase belum dikonfigurasi.' }, { status: 503 });
  let input: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 20_000) return NextResponse.json({ error: 'Profil terlalu besar.' }, { status: 413 });
    input = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return NextResponse.json({ error: 'Objek profil diperlukan.' }, { status: 400 });
  const { invitationId, fullName, age, gender, genderDetail, phone } = input;
  if (typeof invitationId !== 'string' || !UUID.test(invitationId)
      || typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 120
      || typeof age !== 'number' || !Number.isInteger(age) || age < 1 || age > 120
      || typeof gender !== 'string'
      || !(gender === 'female' || gender === 'male' || gender === 'non_binary' || gender === 'self_described' || gender === 'prefer_not_to_say')
      || (genderDetail !== null && typeof genderDetail !== 'string')
      || typeof phone !== 'string' || !/^\+[1-9][0-9]{7,14}$/.test(phone)) {
    return NextResponse.json({ error: 'Maklumat profil tidak sah.' }, { status: 400 });
  }
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || !user.email_confirmed_at) return NextResponse.json({ error: 'Sahkan alamat e-mel daripada jemputan dahulu.' }, { status: 401 });
    const { data, error } = await supabase.rpc('bbk_complete_editorial_onboarding', {
      p_invitation_id: invitationId,
      p_full_name: fullName.trim(),
      p_age: age,
      p_gender: gender,
      p_gender_detail: genderDetail,
      p_phone: phone,
    });
    if (error) {
      const status = error.code === '42501' ? 403 : error.code === '22023' ? 400 : error.code === '55000' ? 409 : 503;
      return NextResponse.json({ error: status === 503 ? 'Onboarding tidak dapat disahkan oleh pangkalan data.' : error.message }, { status, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ result: data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan onboarding tidak tersedia.' }, { status: 503 });
  }
}
