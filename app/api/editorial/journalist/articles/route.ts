import { NextResponse } from 'next/server';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSameOriginMutation } from '@/lib/security/request-origin';

async function activeJournalist() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !user.email_confirmed_at) return { response: NextResponse.json({ error: 'Sesi Wartawan yang disahkan diperlukan.' }, { status: 401 }) };
  const { data: role, error: roleError } = await supabase.from('editorial_roles').select('role,status').eq('user_id', user.id).maybeSingle();
  if (roleError) return { response: NextResponse.json({ error: 'Status akaun tidak dapat disahkan.' }, { status: 503 }) };
  if (role?.role !== 'journalist' || role.status !== 'active') return { response: NextResponse.json({ error: role?.status === 'pending_approval' ? 'Akaun menunggu kelulusan editor.' : 'Akses Wartawan aktif diperlukan.' }, { status: role?.status === 'pending_approval' ? 403 : 401 }) };
  return { supabase, user };
}

export async function GET() {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  try {
    const auth = await activeJournalist();
    if ('response' in auth) return auth.response;
    const { data, error } = await auth.supabase.from('editorial_articles')
      .select('id,slug,status,published_at,payload,updated_at')
      .eq('author_user_id', auth.user.id).is('deleted_at', null).order('updated_at', { ascending: false });
    if (error) return NextResponse.json({ error: 'Draf sendiri tidak dapat dimuatkan.' }, { status: 503 });
    return NextResponse.json({ articles: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Sesi editorial tidak tersedia.' }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  try {
    const auth = await activeJournalist();
    if ('response' in auth) return auth.response;
    const text = await request.text();
    if (text.length > 1_000_000) return NextResponse.json({ error: 'Artikel melebihi had 1 MB.' }, { status: 413 });
    let input: unknown;
    try { input = JSON.parse(text); } catch { return NextResponse.json({ error: 'JSON artikel tidak sah.' }, { status: 400 }); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return NextResponse.json({ error: 'Objek artikel diperlukan.' }, { status: 400 });
    const body = input as Record<string, unknown>;
    if ((body.action !== 'save_draft' && body.action !== 'submit') || !body.article || typeof body.article !== 'object' || Array.isArray(body.article)) {
      return NextResponse.json({ error: 'Tindakan atau kandungan artikel tidak sah.' }, { status: 400 });
    }
    const { data, error } = await auth.supabase.rpc('bbk_save_journalist_article', {
      p_article: body.article,
      p_action: body.action,
    });
    if (error) {
      const status = error.code === '42501' ? 403 : error.code === '22023' ? 400 : error.code === '55000' ? 409 : 503;
      return NextResponse.json({ error: status === 503 ? 'Pangkalan data tidak mengesahkan draf.' : error.message }, { status, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ article: data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan artikel Wartawan tidak tersedia.' }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > 4_000) return NextResponse.json({ error: 'Permintaan terlalu besar.' }, { status: 413 });
  let input: unknown;
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: 'JSON pemadaman tidak sah.' }, { status: 400 }); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return NextResponse.json({ error: 'Objek pemadaman diperlukan.' }, { status: 400 });
  const body = input as Record<string, unknown>;
  if (typeof body.articleId !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(body.articleId)
      || typeof body.note !== 'string' || !body.note.trim() || body.note.trim().length > 1000) {
    return NextResponse.json({ error: 'ID artikel dan sebab pemadaman diperlukan.' }, { status: 400 });
  }
  try {
    const auth = await activeJournalist();
    if ('response' in auth) return auth.response;
    const { data, error } = await auth.supabase.rpc('bbk_delete_journalist_article', {
      p_article_id: body.articleId,
      p_note: body.note.trim(),
    });
    if (error) {
      const status = error.code === '42501' ? 403 : error.code === '22023' ? 400 : error.code === '55000' ? 409 : 503;
      return NextResponse.json({ error: status === 503 ? 'Pangkalan data tidak mengesahkan pemadaman.' : error.message }, { status, headers: { 'Cache-Control': 'no-store' } });
    }
    if (data !== true) return NextResponse.json({ error: 'Artikel tidak ditemui atau tidak boleh dipadam.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json({ deleted: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan pemadaman artikel tidak tersedia.' }, { status: 503 });
  }
}
