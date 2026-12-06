import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

function profilePayload(user: { email?: string; user_metadata?: Record<string, unknown> }) {
  const metadataName = user.user_metadata?.display_name;
  const fullName = user.user_metadata?.full_name;
  const displayName = typeof metadataName === 'string' && metadataName.trim()
    ? metadataName.trim()
    : typeof fullName === 'string' && fullName.trim() ? fullName.trim() : 'Ketua Editor';
  return {
    displayName: displayName.slice(0, 120),
    email: user.email ?? '',
    role: 'chief_editor' as const,
  };
}

export async function GET() {
  const auth = await requireEditorialApiEditor('profil editorial');
  if (auth.response) return auth.response;
  return NextResponse.json({ profile: profilePayload(auth.editor.user) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('profil editorial');
  if (auth.response) return auth.response;

  let input: { displayName?: unknown; role?: unknown };
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: 'JSON profil tidak sah.' }, { status: 400 }); }
  if (Object.hasOwn(input ?? {}, 'role')) {
    return NextResponse.json({ error: 'Role editorial ditetapkan oleh pemilik pangkalan data dan tidak boleh diubah melalui profil.' }, { status: 400 });
  }
  if (typeof input?.displayName !== 'string' || !input.displayName.trim() || input.displayName.trim().length > 120) {
    return NextResponse.json({ error: 'Nama paparan wajib diisi dan tidak boleh melebihi 120 aksara.' }, { status: 400 });
  }

  try {
    const { data, error } = await auth.editor.supabase.auth.updateUser({
      data: { ...auth.editor.user.user_metadata, display_name: input.displayName.trim() },
    });
    if (error || !data.user) return NextResponse.json({ error: 'Profil tidak dapat disimpan ke Supabase Auth.' }, { status: 400 });
    return NextResponse.json({ profile: profilePayload(data.user) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan profil Supabase tidak tersedia buat sementara.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
