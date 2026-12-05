import { NextResponse } from 'next/server';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import type { NewsCategory } from '@/lib/types';

function mapCategory(row: Record<string, unknown>): NewsCategory {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    description: String(row.description ?? ''),
    bureauId: typeof row.bureau_id === 'string' ? row.bureau_id : undefined,
    active: row.active === true,
    sortOrder: Number(row.sort_order ?? 0),
  };
}

export async function GET() {
  if (!supabaseConfigured()) {
    return NextResponse.json({ error: 'Backend kategori belum dikonfigurasi.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const editor = await getVerifiedEditor();
    const supabase = editor?.supabase ?? await createSupabaseServerClient();
    const result = editor
      ? await supabase.from('editorial_categories').select('id,name,slug,bureau_id,description,active,sort_order').order('sort_order').order('name')
      : await supabase.from('public_editorial_categories').select('id,name,slug,bureau_id,description,active,sort_order').order('sort_order').order('name');
    if (result.error || !Array.isArray(result.data) || result.data.length === 0) {
      return NextResponse.json({ error: 'Kategori belum tersedia daripada backend editorial.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ categories: result.data.map((row) => mapCategory(row as Record<string, unknown>)) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan kategori Supabase tidak tersedia.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('kategori');
  if (auth.response) return auth.response;
  let input: { category?: NewsCategory };
  try { input = await request.json() as typeof input; }
  catch { return NextResponse.json({ error: 'JSON kategori tidak sah.' }, { status: 400 }); }

  const category = input?.category;
  if (!category || typeof category.id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(category.id)
      || typeof category.name !== 'string' || !category.name.trim() || category.name.trim().length > 100
      || typeof category.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category.slug) || category.slug.length > 80
      || typeof category.description !== 'string' || category.description.length > 300
      || (category.bureauId !== undefined && (typeof category.bureauId !== 'string' || category.bureauId.length > 80))
      || (category.sortOrder !== undefined && (!Number.isInteger(category.sortOrder) || category.sortOrder < 0 || category.sortOrder > 10000))
      || (category.active !== undefined && typeof category.active !== 'boolean')) {
    return NextResponse.json({ error: 'Nama, slug, penerangan atau susunan kategori tidak sah.' }, { status: 400 });
  }
  try {
    const { data, error } = await auth.editor.supabase.rpc('save_editorial_category', { p_category: category });
    if (error || !data) return NextResponse.json({ error: 'Kategori tidak disimpan. Semak slug pendua atau artikel yang menggunakannya.' }, { status: 400 });
    return NextResponse.json({ category: mapCategory(data as Record<string, unknown>) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Simpanan kategori tidak tersedia buat sementara.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('kategori');
  if (auth.response) return auth.response;
  let input: { id?: unknown };
  try { input = await request.json() as { id?: unknown }; }
  catch { return NextResponse.json({ error: 'JSON kategori tidak sah.' }, { status: 400 }); }
  if (typeof input?.id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(input.id)) {
    return NextResponse.json({ error: 'ID kategori tidak sah.' }, { status: 400 });
  }
  try {
    const { data, error } = await auth.editor.supabase.rpc('deactivate_editorial_category', { p_category_id: input.id });
    if (error || !data) return NextResponse.json({ error: 'Kategori tidak dapat dinyahaktifkan. Sekurang-kurangnya satu kategori mesti kekal aktif.' }, { status: 400 });
    return NextResponse.json({ category: mapCategory(data as Record<string, unknown>) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Pengurusan kategori tidak tersedia buat sementara.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
