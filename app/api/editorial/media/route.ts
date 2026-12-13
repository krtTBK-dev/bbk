import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MediaAsset } from '@/lib/types';
import { replaceEditorialMedia } from '@/lib/editorial/media-replacement';

const mediaBucket = 'newsroom-media';
const uploadTypes: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
};
const storagePathPattern = /^editorial\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,179}$/;

function validateImageSignature(type: string, signature: Uint8Array) {
  const starts = (...bytes: number[]) => bytes.every((byte, index) => signature[index] === byte);
  if (type === 'image/jpeg') return starts(0xff, 0xd8, 0xff);
  if (type === 'image/png') return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (type === 'image/webp') return starts(0x52, 0x49, 0x46, 0x46)
    && signature[8] === 0x57 && signature[9] === 0x45 && signature[10] === 0x42 && signature[11] === 0x50;
  if (type === 'image/gif') return starts(0x47, 0x49, 0x46, 0x38)
    && (signature[4] === 0x37 || signature[4] === 0x39) && signature[5] === 0x61;
  return false;
}

async function referencesToAsset(supabase: SupabaseClient, asset: MediaAsset) {
  const { data, error } = await supabase.from('editorial_articles')
    .select('id,slug,payload').is('deleted_at', null);
  if (error) return { error: true as const, references: [] as string[] };
  const references = (data ?? []).filter((row) => {
    const payload = row.payload as Record<string, unknown>;
    const additionalImages = Array.isArray(payload.additionalImages) ? payload.additionalImages : [];
    return payload.heroImage === asset.url || additionalImages.includes(asset.url)
      || (asset.storagePath && (payload.heroImage === asset.storagePath || additionalImages.includes(asset.storagePath)));
  }).map((row) => String((row.payload as Record<string, unknown>).title ?? row.slug ?? row.id));
  return { error: false as const, references };
}

async function listEditorialMedia() {
  const auth = await requireEditorialApiEditor('perpustakaan media');
  if (auth.response) return auth.response;
  const [{ data, error }, storageProbe] = await Promise.all([
    auth.editor.supabase.from('editorial_media').select('payload').is('deleted_at', null).order('created_at', { ascending: false }),
    auth.editor.supabase.storage.from(mediaBucket).list('editorial', { limit: 1 }),
  ]);
  if (error) return NextResponse.json({ error: 'Media tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({
    media: (data ?? []).map((row) => row.payload),
    storageConfigured: !storageProbe.error,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Uploads new assets or replaces the bytes at a previously registered Storage path. */
async function createOrReplaceEditorialMedia(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > 11 * 1024 * 1024) return NextResponse.json({ error: 'Permintaan melebihi had muat naik.' }, { status: 413 });
  const auth = await requireEditorialApiEditor('perpustakaan media');
  if (auth.response) return auth.response;
  const supabase = auth.editor.supabase;
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  const name = String(form?.get('name') ?? '').trim();
  const credit = String(form?.get('credit') ?? '').trim();
  const category = String(form?.get('category') ?? '').trim();
  const type = String(form?.get('type') ?? 'image');
  const replaceId = String(form?.get('replaceId') ?? '').trim();
  if (!(file instanceof File) || !name || name.length > 180 || !credit || credit.length > 240
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category) || !['image', 'poster'].includes(type)
      || (replaceId && !/^[A-Za-z0-9_-]{1,120}$/.test(replaceId))) {
    return NextResponse.json({ error: 'Fail imej, nama, kredit, kategori atau ID penggantian tidak sah.' }, { status: 400 });
  }
  const { data: categoryRow, error: categoryError } = await supabase
    .from('editorial_categories').select('id').eq('slug', category).eq('active', true).maybeSingle();
  if (categoryError) return NextResponse.json({ error: 'Pangkalan data kategori media tidak tersedia.' }, { status: 503 });
  if (!categoryRow) return NextResponse.json({ error: 'Kategori media tidak aktif atau tidak ditemui.' }, { status: 400 });
  if (!uploadTypes[file.type] || file.size < 1 || file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: 'Format mesti JPEG, PNG, WebP atau GIF dan saiz maksimum 10 MB.' }, { status: 400 });
  }
  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!validateImageSignature(file.type, signature)) {
    return NextResponse.json({ error: 'Kandungan fail tidak sepadan dengan jenis imej yang dibenarkan.' }, { status: 400 });
  }

  if (replaceId) {
    const { data: existingRow, error: existingError } = await supabase.from('editorial_media')
      .select('id,payload').eq('id', replaceId).is('deleted_at', null).maybeSingle();
    if (existingError) return NextResponse.json({ error: 'Pangkalan data media tidak tersedia.' }, { status: 503 });
    if (!existingRow) return NextResponse.json({ error: 'Aset media untuk penggantian tidak ditemui.' }, { status: 404 });
    const existing = existingRow.payload as MediaAsset;
    const path = existing.storagePath;
    if (!path || !storagePathPattern.test(path) || path.split('.').at(-1) !== uploadTypes[file.type]) {
      return NextResponse.json({ error: 'Hanya fail Storage dengan sambungan format yang sama boleh diganti.' }, { status: 400 });
    }
    const saved: MediaAsset & { replacedAt: string } = {
      ...existing, name, credit, category, type: type as 'image' | 'poster',
      replacedAt: new Date().toISOString(), localOnly: false,
    };
    const replacement = await replaceEditorialMedia({
      readOriginal: () => supabase.storage.from(mediaBucket).download(path),
      replaceObject: () => supabase.storage.from(mediaBucket).update(path, file, {
        contentType: file.type, cacheControl: '31536000',
      }),
      persistMetadata: async () => await supabase.from('editorial_media')
        .update({ payload: saved }).eq('id', replaceId).is('deleted_at', null).select('id').maybeSingle(),
      restoreObject: (original) => supabase.storage.from(mediaBucket).update(path, original, {
        contentType: original.type || file.type, cacheControl: '31536000',
      }),
      restoreMetadata: async () => {
        const result = await supabase.from('editorial_media')
          .update({ payload: existing }).eq('id', replaceId).is('deleted_at', null).select('id').maybeSingle();
        return {
          data: result.data,
          error: result.error ?? (result.data ? null : new Error('Metadata asal tidak ditemui semasa pemulihan.')),
        };
      },
    });
    if (!replacement.ok) {
      const error = replacement.stage === 'original_read'
        ? 'Fail asal tidak dapat dibaca; penggantian tidak dibuat.'
        : replacement.storageRestored && replacement.metadataRestored
          ? 'Penggantian gagal; fail dan metadata asal telah dipulihkan.'
          : 'Pemulihan penggantian gagal mengembalikan kedua-dua fail dan metadata asal; semakan operator diperlukan.';
      return NextResponse.json({ error, code: 'DATABASE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ asset: saved, replaced: true }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const path = `editorial/${crypto.randomUUID()}.${uploadTypes[file.type]}`;
  const { error: uploadError } = await supabase.storage.from(mediaBucket).upload(path, file, {
    contentType: file.type, cacheControl: '31536000', upsert: false,
  });
  if (uploadError) return NextResponse.json({ error: `Storage menolak fail: ${uploadError.message}` }, { status: 503, headers: { 'Cache-Control': 'no-store' } });

  const asset: MediaAsset = {
    id: crypto.randomUUID(), name, type: type as 'image' | 'poster',
    url: supabase.storage.from(mediaBucket).getPublicUrl(path).data.publicUrl,
    storagePath: path, credit, category, createdAt: new Date().toISOString(), localOnly: false,
  };
  let metadataError: unknown = null;
  try {
    const result = await supabase.from('editorial_media').insert({
      id: asset.id, payload: asset, deleted_at: null,
    });
    metadataError = result.error;
  } catch (error) {
    metadataError = error;
  }
  if (metadataError) {
    let cleanupFailed = false;
    try {
      const { error: cleanupError } = await supabase.storage.from(mediaBucket).remove([path]);
      cleanupFailed = Boolean(cleanupError);
    } catch {
      cleanupFailed = true;
    }
    return NextResponse.json({
      error: cleanupFailed
        ? 'Metadata gagal disimpan dan objek mungkin tertinggal; operator perlu menyemak bucket.'
        : 'Metadata gagal disimpan; objek upload telah dibersihkan.',
    }, { status: 503 });
  }
  return NextResponse.json({ asset }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}

/** Metadata and image rows are retained as tombstones; the object itself is removed. */
async function deleteEditorialMedia(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('perpustakaan media');
  if (auth.response) return auth.response;
  let input: { id?: unknown };
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: 'JSON media tidak sah.' }, { status: 400 }); }
  if (typeof input?.id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(input.id)) {
    return NextResponse.json({ error: 'ID media tidak sah.' }, { status: 400 });
  }
  const supabase = auth.editor.supabase;
  const { data: row, error: lookupError } = await supabase.from('editorial_media')
    .select('id,payload').eq('id', input.id).is('deleted_at', null).maybeSingle();
  if (lookupError) return NextResponse.json({ error: 'Pangkalan data media tidak tersedia.' }, { status: 503 });
  if (!row) return NextResponse.json({ error: 'Aset media tidak ditemui atau telah dipadam.' }, { status: 404 });
  const asset = row.payload as MediaAsset;
  if (asset.storagePath) {
    if (!storagePathPattern.test(asset.storagePath)) return NextResponse.json({ error: 'Laluan Storage aset tidak sah; objek tidak disentuh.' }, { status: 400 });
    const referenceResult = await referencesToAsset(supabase, asset);
    if (referenceResult.error) return NextResponse.json({ error: 'Penggunaan imej oleh artikel tidak dapat disahkan; pemadaman ditolak.' }, { status: 503 });
    if (referenceResult.references.length) {
      return NextResponse.json({
        error: `Imej masih digunakan oleh ${referenceResult.references.length} artikel. Tanggalkan pautan imej daripada artikel dahulu.`,
        articles: referenceResult.references,
      }, { status: 409 });
    }
  }

  const deletedAt = new Date().toISOString();
  const { data: hidden, error: hideError } = await supabase.from('editorial_media')
    .update({ deleted_at: deletedAt }).eq('id', input.id).is('deleted_at', null).select('id').maybeSingle();
  if (hideError) return NextResponse.json({ error: 'Pangkalan data media gagal menyahaktifkan metadata.' }, { status: 503 });
  if (!hidden) return NextResponse.json({ error: 'Aset media telah dipadam atau tidak ditemui.' }, { status: 404 });
  if (asset.storagePath) {
    let storageFailed = false;
    try {
      const { error: storageError } = await supabase.storage.from(mediaBucket).remove([asset.storagePath]);
      storageFailed = Boolean(storageError);
    } catch {
      storageFailed = true;
    }
    if (storageFailed) {
      let restoreFailed = false;
      try {
        const { error: restoreError } = await supabase.from('editorial_media')
          .update({ deleted_at: null }).eq('id', input.id).eq('deleted_at', deletedAt);
        restoreFailed = Boolean(restoreError);
      } catch {
        restoreFailed = true;
      }
      return NextResponse.json({
        error: restoreFailed
          ? 'Storage gagal memadam imej dan metadata tidak dapat dipulihkan; semakan operator diperlukan.'
          : 'Storage gagal memadam imej; rekod pustaka dipulihkan untuk cubaan semula.',
      }, { status: 503 });
    }
  }
  return NextResponse.json({ ok: true, storageDeleted: Boolean(asset.storagePath) }, { headers: { 'Cache-Control': 'no-store' } });
}

async function saveEditorialMediaMetadata(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('perpustakaan media');
  if (auth.response) return auth.response;
  let asset: MediaAsset;
  try { asset = await request.json() as MediaAsset; }
  catch { return NextResponse.json({ error: 'JSON media tidak sah.' }, { status: 400 }); }
  if (!asset || typeof asset.id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(asset.id)
      || typeof asset.name !== 'string' || !asset.name.trim() || asset.name.length > 180
      || typeof asset.credit !== 'string' || !asset.credit.trim() || asset.credit.length > 240
      || !['image', 'poster', 'video'].includes(asset.type)
      || typeof asset.category !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(asset.category)
      || typeof asset.url !== 'string' || JSON.stringify(asset).length > 1_000_000) {
    return NextResponse.json({ error: 'Data media tidak lengkap, kategori/jenis tidak sah, atau melebihi 1 MB.' }, { status: 400 });
  }
  if (/^data:/i.test(asset.url)) return NextResponse.json({ error: 'Data URI tidak dibenarkan; gunakan upload Storage atau URL HTTPS.' }, { status: 400 });
  if (asset.url.startsWith('/') && !asset.url.startsWith('//')) {
    if (!/^\/[A-Za-z0-9/_#?=.%+-]+$/.test(asset.url)) return NextResponse.json({ error: 'Laluan media relatif tidak sah.' }, { status: 400 });
  } else {
    try {
      const url = new URL(asset.url);
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error('invalid URL');
    } catch {
      return NextResponse.json({ error: 'URL media mesti HTTPS yang sah atau laluan relatif laman.' }, { status: 400 });
    }
  }
  if (asset.storagePath && !storagePathPattern.test(asset.storagePath)) return NextResponse.json({ error: 'Laluan Storage media tidak sah.' }, { status: 400 });
  const { data: categoryRow, error: categoryError } = await auth.editor.supabase
    .from('editorial_categories').select('id').eq('slug', asset.category).eq('active', true).maybeSingle();
  if (categoryError) return NextResponse.json({ error: 'Pangkalan data kategori media tidak tersedia.' }, { status: 503 });
  if (!categoryRow) return NextResponse.json({ error: 'Kategori media tidak aktif atau tidak ditemui.' }, { status: 400 });
  const saved = { ...asset, name: asset.name.trim(), credit: asset.credit.trim(), localOnly: false, createdAt: asset.createdAt || new Date().toISOString() };
  const { error } = await auth.editor.supabase.from('editorial_media').upsert({ id: saved.id, payload: saved, deleted_at: null }, { onConflict: 'id' });
  if (error) return NextResponse.json({ error: 'Pangkalan data media gagal menyimpan metadata.' }, { status: 503 });
  return NextResponse.json({ asset: saved });
}

export async function GET() {
  try { return await listEditorialMedia(); }
  catch { return NextResponse.json({ error: 'Pangkalan data atau Storage media tidak tersedia.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}

export async function POST(request: Request) {
  try { return await createOrReplaceEditorialMedia(request); }
  catch (cause) {
    const detail = cause instanceof Error ? cause.message : 'Ralat tidak diketahui';
    return NextResponse.json({ error: `Muat naik gagal di pelayan: ${detail}` }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function DELETE(request: Request) {
  try { return await deleteEditorialMedia(request); }
  catch { return NextResponse.json({ error: 'Pangkalan data atau Storage gagal memadam media.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}

export async function PUT(request: Request) {
  try { return await saveEditorialMediaMetadata(request); }
  catch { return NextResponse.json({ error: 'Pangkalan data media tidak tersedia.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
