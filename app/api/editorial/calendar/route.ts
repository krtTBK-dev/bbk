import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STATUSES = new Set(['draft','published','cancelled']);
function validIso(value: unknown) { return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)); }

export async function GET() {
  const auth = await requireEditorialApiEditor('kalendar komuniti');
  if (auth.response) return auth.response;
  const { data, error } = await auth.editor.supabase.from('editorial_calendar_events')
    .select('id,title,description,starts_at,ends_at,location,category,status,created_at,updated_at')
    .order('starts_at', { ascending: true }).limit(500);
  if (error) return NextResponse.json({ error: 'Kalendar komuniti tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({ events: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('kalendar komuniti');
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'Data acara tidak sah.' }, { status: 400 }); }
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const startsAt = body.startsAt;
  const endsAt = body.endsAt === '' || body.endsAt === null ? null : body.endsAt;
  const location = typeof body.location === 'string' ? body.location.trim() : '';
  const category = typeof body.category === 'string' ? body.category : '';
  if (!title || title.length > 180 || description.length > 4000 || !validIso(startsAt)
      || (endsAt !== null && (!validIso(endsAt) || Date.parse(String(endsAt)) < Date.parse(String(startsAt))))
      || location.length > 240 || !SLUG.test(category)) {
    return NextResponse.json({ error: 'Tajuk, penerangan, tarikh, lokasi atau kategori acara tidak sah.' }, { status: 400 });
  }
  const { data, error } = await auth.editor.supabase.from('editorial_calendar_events').insert({
    title, description, starts_at: new Date(String(startsAt)).toISOString(),
    ends_at: endsAt ? new Date(String(endsAt)).toISOString() : null,
    location, category, status: 'draft', created_by: auth.editor.user.id,
  }).select('id,title,description,starts_at,ends_at,location,category,status,created_at,updated_at').single();
  if (error) return NextResponse.json({ error: 'Acara gagal disimpan.' }, { status: 503 });
  return NextResponse.json({ event: data, code: 'SAVED' }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('kalendar komuniti');
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'Data acara tidak sah.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  const status = typeof body.status === 'string' ? body.status : '';
  if (!UUID.test(id) || !STATUSES.has(status)) return NextResponse.json({ error: 'ID atau status acara tidak sah.' }, { status: 400 });
  const { data, error } = await auth.editor.supabase.from('editorial_calendar_events')
    .update({ status, updated_at: new Date().toISOString() }).eq('id', id)
    .select('id,title,description,starts_at,ends_at,location,category,status,created_at,updated_at').maybeSingle();
  if (error) return NextResponse.json({ error: 'Status acara gagal disimpan.' }, { status: 503 });
  if (!data) return NextResponse.json({ error: 'Acara tidak ditemui.' }, { status: 404 });
  return NextResponse.json({ event: data, code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
}
