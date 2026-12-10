import { timingSafeEqual } from 'node:crypto';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isAuthorized(request: Request) {
  const expected = process.env.BBK_EDITORIAL_OPERATOR_SECRET;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!expected || expected.length < 32 || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

/** Operator-only Chief suspension. The RPC rechecks service_role and audits the DB transition. */
export async function POST(request: Request) {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!process.env.BBK_EDITORIAL_OPERATOR_SECRET || process.env.BBK_EDITORIAL_OPERATOR_SECRET.length < 32
      || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Kawalan operator editorial belum dikonfigurasi.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!isAuthorized(request)) return NextResponse.json({ error: 'Tidak dibenarkan.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });

  let input: unknown;
  try {
    const text = await request.text();
    if (text.length > 4_000) return NextResponse.json({ error: 'Permintaan terlalu besar.' }, { status: 413, headers: { 'Cache-Control': 'no-store' } });
    input = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return NextResponse.json({ error: 'Objek tindakan diperlukan.' }, { status: 400 });
  const body = input as Record<string, unknown>;
  if (typeof body.userId !== 'string' || !UUID.test(body.userId)
      || (body.status !== 'active' && body.status !== 'suspended')
      || typeof body.note !== 'string' || !body.note.trim() || body.note.trim().length > 1000) {
    return NextResponse.json({ error: 'ID, status atau sebab perubahan Chief tidak sah.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc('bbk_set_chief_editor_status', {
      p_user_id: body.userId,
      p_status: body.status,
      p_note: body.note.trim(),
    });
    if (error) {
      const status = error.code === '42501' ? 403 : error.code === '22023' ? 400
        : error.code === '55000' || error.code === 'P0002' ? 409 : 503;
      return NextResponse.json({ error: status === 503 ? 'Pangkalan data tidak dapat mengesahkan status Chief.' : error.message }, { status, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ result: data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Supabase Admin tidak tersedia.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
