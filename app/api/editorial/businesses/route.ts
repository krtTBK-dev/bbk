import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(['verified','rejected','suspended']);

export async function GET() {
  const auth = await requireEditorialApiEditor('direktori perniagaan');
  if (auth.response) return auth.response;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from('businesses')
      .select('id,slug,name,description,category_id,business_type,state,district,locality,address,whatsapp,website_url,facebook_url,instagram_url,tiktok_url,contact_name,contact_phone,contact_email,claims_bukit_kepayang_resident,is_bukit_kepayang_resident,verification_status,is_featured,verified_at,created_at,updated_at')
      .order('created_at', { ascending: false }).limit(500);
    if (error) return NextResponse.json({ error: 'Rekod direktori tidak dapat dimuat.' }, { status: 503 });
    return NextResponse.json({ businesses: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Pangkalan data direktori tidak tersedia.' }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('direktori perniagaan');
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'Arahan semakan tidak sah.' }, { status: 400 }); }

  const id = typeof body.id === 'string' ? body.id : '';
  const status = typeof body.verification_status === 'string' ? body.verification_status : '';
  const localBadge = body.is_bukit_kepayang_resident === true;
  if (!UUID.test(id) || !STATUSES.has(status) || typeof body.is_bukit_kepayang_resident !== 'boolean') {
    return NextResponse.json({ error: 'ID atau keputusan pengesahan tidak sah.' }, { status: 400 });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc('set_business_verification_status', {
      p_business_id: id,
      p_status: status,
      p_actor_user_id: auth.editor.user.id,
      p_is_bukit_kepayang_resident: localBadge,
    });
    if (error) return NextResponse.json({ error: 'Keputusan tidak dapat disimpan atau kuasa pengesahan tidak sah.' }, { status: 503 });
    if (data !== true) return NextResponse.json({ error: 'Rekod perniagaan tidak ditemui.' }, { status: 404 });
    return NextResponse.json({ code: 'SAVED', business: { id, verification_status: status } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan direktori tidak tersedia.' }, { status: 503 });
  }
}
