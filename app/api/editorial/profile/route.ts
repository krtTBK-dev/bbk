import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

function profilePayload(user: { email?: string; user_metadata?: Record<string, unknown> }, role: 'chief_editor' | 'assistant_chief_editor') {
  const metadataName = user.user_metadata?.display_name;
  const fullName = user.user_metadata?.full_name;
  const displayName = typeof metadataName === 'string' && metadataName.trim()
    ? metadataName.trim()
    : typeof fullName === 'string' && fullName.trim() ? fullName.trim() : 'Ketua Editor';
  return {
    displayName: displayName.slice(0, 120),
    email: user.email ?? '',
    role,
  };
}

export async function GET() {
  const auth = await requireEditorialApiEditor('profil editorial');
  if (auth.response) return auth.response;
  return NextResponse.json({ profile: profilePayload(auth.editor.user, auth.editor.role) }, { headers: { 'Cache-Control': 'no-store' } });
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

  const displayName = input.displayName.trim();
  try {
    // The target user ID comes only from the already-verified editor session.
    // An editor cannot supply another user ID or change their own role.
    const admin = createSupabaseAdminClient();
    const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(
      auth.editor.user.id,
      { user_metadata: { ...auth.editor.user.user_metadata, display_name: displayName } },
    );
    if (updateError || !updated?.user) {
      return NextResponse.json({ error: 'Supabase Auth gagal menyimpan nama paparan.', code: 'DATABASE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    const { data: verified, error: verifyError } = await admin.auth.admin.getUserById(auth.editor.user.id);
    const savedUser = verified?.user;
    if (verifyError || !savedUser || savedUser.user_metadata?.display_name !== displayName
        || savedUser.id !== auth.editor.user.id) {
      return NextResponse.json({ error: 'Nama paparan tidak sepadan dengan rekod Auth selepas simpanan.', code: 'DATABASE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ profile: profilePayload(savedUser, auth.editor.role), code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan Supabase Auth tidak tersedia buat sementara.', code: 'DATABASE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
