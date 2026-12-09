import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SECTION_IDS = [
  'utama', 'lagi-berita', 'tumpuan-editor', 'ringkasan',
  'pilihan-editor', 'laporan-khas', 'berita-terkini', 'biro-group',
  'galeri', 'seruan-komuniti',
  'biro-berita-komuniti', 'biro-pendidikan', 'biro-ekonomi', 'biro-kesihatan',
  'biro-sukan', 'biro-kebudayaan', 'biro-agama', 'biro-pembangunan',
  'paling-dibaca', 'suara-penduduk', 'dunia-perniagaan',
] as const;

const LIMITS: Record<string, [number, number]> = {
  'lagi-berita': [1, 6],
  'tumpuan-editor': [1, 5],
  'ringkasan': [1, 6],
  'pilihan-editor': [1, 8],
  'berita-terkini': [1, 12],
  galeri: [1, 5],
  'biro-berita-komuniti': [0, 4],
  'biro-pendidikan': [0, 4],
  'biro-ekonomi': [0, 4],
  'biro-kesihatan': [0, 4],
  'biro-sukan': [0, 4],
  'biro-kebudayaan': [0, 4],
  'biro-agama': [0, 4],
  'biro-pembangunan': [0, 4],
  'paling-dibaca': [1, 5],
};

const SECTION_KEYS = new Set(['id', 'visible', 'removed', 'title', 'subtitle', 'limit', 'picks', 'showImage', 'showSummary']);
const NO_STORE = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };

function validateSections(value: unknown): string | null {
  if (!Array.isArray(value) || value.length !== SECTION_IDS.length) return 'Senarai seksyen tidak lengkap.';
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return 'Konfigurasi seksyen tidak sah.';
    const section = item as Record<string, unknown>;
    if (typeof section.id !== 'string' || !SECTION_IDS.includes(section.id as typeof SECTION_IDS[number]) || seen.has(section.id)) {
      return 'ID seksyen tidak sah atau berulang.';
    }
    seen.add(section.id);
    if (Object.keys(section).some((key) => !SECTION_KEYS.has(key))) return 'Medan konfigurasi seksyen tidak dibenarkan.';
    if (typeof section.visible !== 'boolean' || typeof section.removed !== 'boolean') return 'Status paparan seksyen tidak sah.';
    if (section.title !== undefined && (typeof section.title !== 'string' || section.title.length > 120)) return 'Tajuk seksyen melebihi had.';
    if (section.subtitle !== undefined && (typeof section.subtitle !== 'string' || section.subtitle.length > 180)) return 'Subtajuk seksyen melebihi had.';
    if (section.limit !== undefined) {
      const range = LIMITS[section.id];
      if (!range || !Number.isInteger(section.limit) || (section.limit as number) < range[0] || (section.limit as number) > range[1]) {
        return 'Bilangan artikel seksyen di luar julat.';
      }
    }
    if (section.picks !== undefined) {
      if (section.id !== 'pilihan-editor' || !Array.isArray(section.picks) || section.picks.length > 8
          || section.picks.some((slug) => typeof slug !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
          || new Set(section.picks).size !== section.picks.length) return 'Pilihan artikel editor tidak sah.';
    }
    if ((section.showImage !== undefined && typeof section.showImage !== 'boolean')
        || (section.showSummary !== undefined && typeof section.showSummary !== 'boolean')) return 'Tetapan media seksyen tidak sah.';
  }
  if (seen.size !== SECTION_IDS.length || SECTION_IDS.some((id) => !seen.has(id))) return 'Satu atau lebih seksyen tiada.';
  return null;
}

export async function GET() {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from('editorial_homepage_layout')
      .select('payload,updated_at').eq('id', 'global').maybeSingle();
    if (error) return NextResponse.json({ error: 'Susun atur muka hadapan tidak dapat dimuatkan.' }, { status: 503, headers: NO_STORE });
    const sections = data?.payload?.sections;
    const isValid = !sections || validateSections(sections) === null;
    return NextResponse.json({
      sections: isValid ? (sections ?? null) : null,
      updatedAt: data?.updated_at ?? null,
    }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan susun atur muka hadapan tidak tersedia.' }, { status: 503, headers: NO_STORE });
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403, headers: NO_STORE });
  const auth = await requireEditorialApiEditor('susun atur muka hadapan');
  if (auth.response) return auth.response;

  let input: { sections?: unknown };
  try {
    const body = await request.text();
    if (body.length > 262_144) return NextResponse.json({ error: 'Konfigurasi melebihi had 256 KiB.' }, { status: 413, headers: NO_STORE });
    input = JSON.parse(body) as { sections?: unknown };
  } catch {
    return NextResponse.json({ error: 'JSON konfigurasi tidak sah.' }, { status: 400, headers: NO_STORE });
  }
  const validationError = validateSections(input?.sections);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400, headers: NO_STORE });

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from('editorial_homepage_layout').upsert({
      id: 'global',
      payload: { sections: input.sections },
      updated_by: auth.editor.user.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' }).select('updated_at').single();
    if (error || !data) return NextResponse.json({ error: 'Pangkalan data gagal menyimpan susun atur.' }, { status: 503, headers: NO_STORE });
    return NextResponse.json({ code: 'SAVED', sections: input.sections, updatedAt: data.updated_at }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan susun atur muka hadapan tidak tersedia.' }, { status: 503, headers: NO_STORE });
  }
}
