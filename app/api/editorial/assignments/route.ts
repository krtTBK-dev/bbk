import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const ID = /^[A-Za-z0-9_-]{1,120}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(['new','in_coverage','submitted','pending_review','revision','approved','completed','cancelled']);
const PRIORITIES = new Set(['normal','high','urgent']);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
}

export async function GET() {
  const auth = await requireEditorialApiEditor('assignment desk');
  if (auth.response) return auth.response;
  const { data, error } = await auth.editor.supabase.from('editorial_assignments')
    .select('id,payload,assigned_to,created_at,updated_at')
    .order('coverage_date', { ascending: true })
    .limit(500);
  if (error) return NextResponse.json({ error: 'Senarai tugasan tidak dapat dimuat daripada Supabase.' }, { status: 503 });
  return NextResponse.json({ assignments: (data ?? []).map((row) => row.payload), source: 'supabase' },
    { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('assignment desk');
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'JSON tugasan tidak sah.' }, { status: 400 }); }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const reporterId = typeof body.reporterId === 'string' ? body.reporterId : '';
  const category = typeof body.category === 'string' ? body.category : '';
  const location = typeof body.location === 'string' ? body.location.trim() : '';
  const coverageDate = body.coverageDate;
  const instructions = typeof body.instructions === 'string' ? body.instructions.trim() : '';
  const priority = body.priority;
  if (!title || title.length > 180 || !UUID.test(reporterId) || !SLUG.test(category)
      || !location || location.length > 240 || !validDate(coverageDate)
      || instructions.length > 4000 || !PRIORITIES.has(String(priority))) {
    return NextResponse.json({ error: 'Tajuk, wartawan aktif, kategori, lokasi, tarikh atau keutamaan tugasan tidak sah.' }, { status: 400 });
  }

  const { data: role, error: roleError } = await auth.editor.supabase.from('editorial_roles')
    .select('user_id').eq('user_id', reporterId).eq('role', 'journalist').eq('status', 'active').maybeSingle();
  if (roleError) return NextResponse.json({ error: 'Status akaun wartawan tidak dapat disahkan.' }, { status: 503 });
  if (!role) return NextResponse.json({ error: 'Wartawan mesti mempunyai akaun aktif yang diluluskan.' }, { status: 400 });
  const { data: profile } = await auth.editor.supabase.from('editorial_profiles')
    .select('full_name').eq('user_id', reporterId).maybeSingle();

  const timestamp = new Date().toISOString();
  const id = crypto.randomUUID();
  const assignment = {
    id, title, reporterId, reporterName: profile?.full_name ?? 'Wartawan',
    category, location, coverageDate, instructions, priority,
    status: 'new', createdAt: timestamp, updatedAt: timestamp,
  };
  const { error } = await auth.editor.supabase.from('editorial_assignments').insert({
    id, assigned_to: reporterId, payload: assignment, created_by: auth.editor.user.id,
  });
  if (error) return NextResponse.json({ error: 'Supabase gagal menyimpan tugasan.' }, { status: 503 });
  return NextResponse.json({ assignment, code: 'SAVED' }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('assignment desk');
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'JSON tugasan tidak sah.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  const status = typeof body.status === 'string' ? body.status : '';
  if (!ID.test(id) || !STATUSES.has(status)) return NextResponse.json({ error: 'ID atau status tugasan tidak sah.' }, { status: 400 });
  const { data: existing, error: readError } = await auth.editor.supabase.from('editorial_assignments')
    .select('payload').eq('id', id).maybeSingle();
  if (readError) return NextResponse.json({ error: 'Tugasan tidak dapat dibaca.' }, { status: 503 });
  if (!existing) return NextResponse.json({ error: 'Tugasan tidak ditemui.' }, { status: 404 });
  const assignment = { ...(existing.payload as Record<string, unknown>), status, updatedAt: new Date().toISOString() };
  const { error } = await auth.editor.supabase.from('editorial_assignments')
    .update({ payload: assignment, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) return NextResponse.json({ error: 'Status tugasan gagal disimpan.' }, { status: 503 });
  return NextResponse.json({ assignment, code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
}
