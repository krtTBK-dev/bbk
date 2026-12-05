import { NextResponse } from 'next/server';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import type { MediaAsset } from '@/lib/types';

export async function GET() {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  const { data, error } = await editor.supabase.from('editorial_media').select('payload').is('deleted_at', null).order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Media tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({ media: (data ?? []).map((row) => row.payload) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: Request) {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  let asset: MediaAsset;
  try { asset = await request.json() as MediaAsset; } catch { return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 }); }
  if (!asset?.id || !asset.name || !asset.url || JSON.stringify(asset).length > 1_000_000) return NextResponse.json({ error: 'Data media tidak lengkap atau melebihi 1 MB.' }, { status: 400 });
  if (/^data:/i.test(asset.url)) return NextResponse.json({ error: 'Muat naik fail memerlukan bucket Storage newsroom-media. Bucket dan polisi RLS belum disediakan; data URI tidak akan disimpan dalam PostgreSQL.' }, { status: 503 });
  if (!(asset.url.startsWith('/') && !asset.url.startsWith('//')) && !/^https:\/\//i.test(asset.url)) return NextResponse.json({ error: 'URL media mesti laluan relatif laman atau HTTPS.' }, { status: 400 });
  const saved = { ...asset, localOnly: false, createdAt: asset.createdAt || new Date().toISOString() };
  const { error } = await editor.supabase.from('editorial_media').upsert({ id: saved.id, payload: saved, deleted_at: null }, { onConflict: 'id' });
  if (error) return NextResponse.json({ error: 'Media tidak dapat disimpan.' }, { status: 400 });
  return NextResponse.json({ asset: saved });
}

export async function DELETE(request: Request) {
  const editor = await getVerifiedEditor();
  if (!editor) return NextResponse.json({ error: 'Akses Ketua Editor diperlukan.' }, { status: 403 });
  const { id } = await request.json().catch(() => ({ id: '' }));
  if (typeof id !== 'string' || !id) return NextResponse.json({ error: 'ID media diperlukan.' }, { status: 400 });
  const { error } = await editor.supabase.from('editorial_media').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) return NextResponse.json({ error: 'Media tidak dapat dipadam.' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
