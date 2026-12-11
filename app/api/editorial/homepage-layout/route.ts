import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const SECTION_TYPES = new Set(['lead','latest','editor_picks','category','community']);
function validSections(value: unknown): value is Array<Record<string, unknown>> {
  if (!Array.isArray(value) || value.length > 12) return false;
  const ids = new Set<string>();
  return value.every((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const section = item as Record<string, unknown>;
    if (typeof section.id !== 'string' || !/^[a-z0-9_-]{1,40}$/.test(section.id) || ids.has(section.id)) return false;
    if (typeof section.title !== 'string' || !section.title.trim() || section.title.length > 80) return false;
    if (typeof section.type !== 'string' || !SECTION_TYPES.has(section.type)) return false;
    if (typeof section.enabled !== 'boolean') return false;
    if (section.category !== undefined && (typeof section.category !== 'string' || !/^[a-z0-9-]{1,80}$/.test(section.category))) return false;
    ids.add(section.id); return true;
  });
}

export async function GET() {
  const auth = await requireEditorialApiEditor('homepage visual manager');
  if (auth.response) return auth.response;
  const { data, error } = await auth.editor.supabase.from('editorial_homepage_layout')
    .select('payload,published_payload,updated_at').eq('id','global').maybeSingle();
  if (error) return NextResponse.json({ error: 'Susun atur muka hadapan tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({
    draft: data?.payload ?? { sections: [] },
    published: data?.published_payload ?? { sections: [] },
    updatedAt: data?.updated_at ?? null,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('homepage visual manager');
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'Susun atur tidak sah.' }, { status: 400 }); }
  if (!validSections(body.sections) || typeof body.publish !== 'boolean') {
    return NextResponse.json({ error: 'Bahagian muka hadapan tidak sah.' }, { status: 400 });
  }
  const layout = { sections: body.sections };
  const { data: current } = await auth.editor.supabase.from('editorial_homepage_layout')
    .select('published_payload').eq('id','global').maybeSingle();
  const { error } = await auth.editor.supabase.from('editorial_homepage_layout').upsert({
    id: 'global', payload: layout,
    published_payload: body.publish ? layout : (current?.published_payload ?? { sections: [] }),
    updated_by: auth.editor.user.id, updated_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: 'Susun atur gagal disimpan.' }, { status: 503 });
  return NextResponse.json({ code: body.publish ? 'PUBLISHED' : 'SAVED', draft: layout,
    published: body.publish ? layout : (current?.published_payload ?? { sections: [] }) },
    { headers: { 'Cache-Control': 'no-store' } });
}
