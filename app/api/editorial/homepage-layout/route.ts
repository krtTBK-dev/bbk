import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const HOME_SECTIONS = new Set([
  'utama','lagi-berita','tumpuan-editor','ringkasan','pilihan-editor','laporan-khas',
  'berita-terkini','biro-group','galeri','seruan-komuniti','biro-berita-komuniti',
  'biro-pendidikan','biro-ekonomi','biro-kesihatan','biro-sukan','biro-kebudayaan',
  'biro-agama','biro-pembangunan','paling-dibaca','suara-penduduk','dunia-perniagaan',
]);
function validSections(value: unknown): value is Array<Record<string, unknown>> {
  if (!Array.isArray(value) || value.length > 40) return false;
  const ids = new Set<string>();
  return value.every((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const section = item as Record<string, unknown>;
    if (typeof section.id !== 'string' || !HOME_SECTIONS.has(section.id) || ids.has(section.id)) return false;
    if (typeof section.visible !== 'boolean' || typeof section.removed !== 'boolean') return false;
    if (section.title !== undefined && (typeof section.title !== 'string' || section.title.length > 100)) return false;
    if (section.subtitle !== undefined && (typeof section.subtitle !== 'string' || section.subtitle.length > 160)) return false;
    if (section.limit !== undefined && (!Number.isInteger(section.limit) || Number(section.limit) < 0 || Number(section.limit) > 20)) return false;
    if (section.picks !== undefined && (!Array.isArray(section.picks) || section.picks.length > 8
      || !section.picks.every((slug) => typeof slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)))) return false;
    if (section.showImage !== undefined && typeof section.showImage !== 'boolean') return false;
    if (section.showSummary !== undefined && typeof section.showSummary !== 'boolean') return false;
    ids.add(section.id);
    return true;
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
