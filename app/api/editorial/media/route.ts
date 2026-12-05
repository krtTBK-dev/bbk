import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import type { MediaAsset } from '@/lib/types';

const mediaBucket = 'newsroom-media';
const uploadTypes: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
};

export async function GET() {
  const auth = await requireEditorialApiEditor('perpustakaan media');
  if (auth.response) return auth.response;
  const editor = auth.editor;
  const [{ data, error }, storageProbe] = await Promise.all([
    editor.supabase.from('editorial_media').select('payload').is('deleted_at', null).order('created_at', { ascending: false }),
    editor.supabase.storage.from(mediaBucket).list('editorial', { limit: 1 }),
  ]);
  if (error) return NextResponse.json({ error: 'Media tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({
    media: (data ?? []).map((row) => row.payload),
    storageConfigured: !storageProbe.error,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Authenticated server-side upload: the user's JWT is used, never a service key. */
export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > 11 * 1024 * 1024) return NextResponse.json({ error: 'Permintaan melebihi had muat naik.' }, { status: 413 });
  const auth = await requireEditorialApiEditor('perpustakaan media');
  if (auth.response) return auth.response;
  const editor = auth.editor;
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  const name = String(form?.get('name') ?? '').trim();
  const credit = String(form?.get('credit') ?? '').trim();
  const category = String(form?.get('category') ?? '').trim();
  const type = String(form?.get('type') ?? 'image');
  if (!(file instanceof File) || !name || !credit || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category) || !['image', 'poster'].includes(type)) {
    return NextResponse.json({ error: 'Fail imej, nama, kredit dan kategori diperlukan.' }, { status: 400 });
  }
  const { data: categoryRow, error: categoryError } = await editor.supabase
    .from('editorial_categories').select('id').eq('slug', category).eq('active', true).maybeSingle();
  if (categoryError || !categoryRow) return NextResponse.json({ error: 'Kategori media tidak aktif atau tidak ditemui.' }, { status: 400 });
  if (!uploadTypes[file.type] || file.size < 1 || file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: 'Format mesti JPEG, PNG, WebP atau GIF dan saiz maksimum 10 MB.' }, { status: 400 });
  }
  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (...bytes: number[]) => bytes.every((byte, index) => signature[index] === byte);
  const isWebp = starts(0x52, 0x49, 0x46, 0x46) && signature[8] === 0x57 && signature[9] === 0x45 && signature[10] === 0x42 && signature[11] === 0x50;
  const signatureMatches = file.type === 'image/jpeg' ? starts(0xff, 0xd8, 0xff)
    : file.type === 'image/png' ? starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
      : file.type === 'image/webp' ? isWebp
        : starts(0x47, 0x49, 0x46, 0x38) && (signature[4] === 0x37 || signature[4] === 0x39) && signature[5] === 0x61;
  if (!signatureMatches) return NextResponse.json({ error: 'Kandungan fail tidak sepadan dengan jenis imej yang dibenarkan.' }, { status: 400 });
  const path = `editorial/${crypto.randomUUID()}.${uploadTypes[file.type]}`;
  const { error: uploadError } = await editor.supabase.storage.from(mediaBucket).upload(path, file, {
    contentType: file.type, cacheControl: '31536000', upsert: false,
  });
  if (uploadError) return NextResponse.json({ error: 'Fail tidak dapat dimuat naik ke Storage.' }, { status: 400 });

  const asset: MediaAsset & { storagePath: string } = {
    id: crypto.randomUUID(), name: name.slice(0, 180), type: type as 'image' | 'poster',
    url: editor.supabase.storage.from(mediaBucket).getPublicUrl(path).data.publicUrl,
    storagePath: path, credit: credit.slice(0, 240), category: category.slice(0, 100),
    createdAt: new Date().toISOString(), localOnly: false,
  };
  const { error: metadataError } = await editor.supabase.from('editorial_media').insert({
    id: asset.id, payload: asset, deleted_at: null,
  });
  if (metadataError) {
    const { error: cleanupError } = await editor.supabase.storage.from(mediaBucket).remove([path]);
    return NextResponse.json({
      error: cleanupError
        ? 'Metadata gagal disimpan dan objek mungkin tertinggal; operator perlu menyemak bucket.'
        : 'Metadata gagal disimpan; objek upload telah dibersihkan.',
    }, { status: 400 });
  }
  return NextResponse.json({ asset }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('perpustakaan media');
  if (auth.response) return auth.response;
  const editor = auth.editor;
  let asset: MediaAsset;
  try { asset = await request.json() as MediaAsset; } catch { return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 }); }
  if (!asset?.id || !asset.name || !asset.url || !asset.credit
      || !['image', 'poster', 'video'].includes(asset.type)
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(asset.category)
      || JSON.stringify(asset).length > 1_000_000) {
    return NextResponse.json({ error: 'Data media tidak lengkap, kategori/jenis tidak sah, atau melebihi 1 MB.' }, { status: 400 });
  }
  if (/^data:/i.test(asset.url)) return NextResponse.json({ error: 'Data URI tidak dibenarkan; gunakan upload Storage atau URL HTTPS.' }, { status: 400 });
  if (!(asset.url.startsWith('/') && !asset.url.startsWith('//')) && !/^https:\/\//i.test(asset.url)) return NextResponse.json({ error: 'URL media mesti laluan relatif laman atau HTTPS.' }, { status: 400 });
  const { data: categoryRow, error: categoryError } = await editor.supabase
    .from('editorial_categories').select('id').eq('slug', asset.category).eq('active', true).maybeSingle();
  if (categoryError || !categoryRow) return NextResponse.json({ error: 'Kategori media tidak aktif atau tidak ditemui.' }, { status: 400 });
  const saved = { ...asset, localOnly: false, createdAt: asset.createdAt || new Date().toISOString() };
  const { error } = await editor.supabase.from('editorial_media').upsert({ id: saved.id, payload: saved, deleted_at: null }, { onConflict: 'id' });
  if (error) return NextResponse.json({ error: 'Media tidak dapat disimpan.' }, { status: 400 });
  return NextResponse.json({ asset: saved });
}

export async function DELETE(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('perpustakaan media');
  if (auth.response) return auth.response;
  const editor = auth.editor;
  const { id } = await request.json().catch(() => ({ id: '' }));
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) return NextResponse.json({ error: 'ID media tidak sah.' }, { status: 400 });
  const { error } = await editor.supabase.from('editorial_media').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) return NextResponse.json({ error: 'Media tidak dapat dipadam.' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
