import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import { runEditorialRpc } from '@/lib/editorial/rpc';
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

function authUserFromResult(result: { ok: boolean; data?: unknown }) {
  if (!result.ok || !result.data || typeof result.data !== 'object' || !('user' in result.data)) return null;
  const user = (result.data as { user?: unknown }).user;
  return user && typeof user === 'object' ? user as { id?: string; email?: string; user_metadata?: Record<string, unknown> } : null;
}

export async function GET() {
  const auth = await requireEditorialApiEditor('profil editorial');
  if (auth.response) return auth.response;

  const lookup = await runEditorialRpc(() => createSupabaseAdminClient().auth.admin.getUserById(auth.editor.user.id));
  const user = authUserFromResult(lookup);
  if (!user) {
    return NextResponse.json({ error: 'Profil Auth tidak dapat disahkan daripada rekod pengguna.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(
    { profile: profilePayload(user, auth.editor.role) },
    { headers: { 'Cache-Control': 'no-store', 'X-BBK-Build-SHA': process.env.BBK_BUILD_SHA ?? 'unknown' } },
  );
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
  const admin = createSupabaseAdminClient();

  // Read the current canonical metadata, then update only this already-verified
  // editor's own Auth user. The user id comes from the authenticated session,
  // never from request input.
  const currentResult = await runEditorialRpc(() => admin.auth.admin.getUserById(auth.editor.user.id));
  const currentUser = authUserFromResult(currentResult);
  if (!currentUser || currentUser.id !== auth.editor.user.id) {
    return NextResponse.json({ error: 'Rekod akaun editor tidak dapat disahkan sebelum simpanan.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  const update = await runEditorialRpc(() => admin.auth.admin.updateUserById(auth.editor.user.id, {
    user_metadata: { ...(currentUser.user_metadata ?? {}), display_name: displayName },
  }));
  const updatedUser = authUserFromResult(update);
  if (!updatedUser || updatedUser.id !== auth.editor.user.id) {
    return NextResponse.json({ error: 'Supabase Auth gagal menyimpan nama paparan.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  // Verify the canonical Auth record after the update before returning SAVED.
  const verification = await runEditorialRpc(() => admin.auth.admin.getUserById(auth.editor.user.id));
  const verifiedUser = authUserFromResult(verification);
  if (!verifiedUser || verifiedUser.id !== auth.editor.user.id
      || verifiedUser.user_metadata?.display_name !== displayName) {
    return NextResponse.json({
      error: 'Supabase Auth belum mengesahkan nama paparan baharu selepas simpanan.',
      code: 'PROFILE_NOT_CONFIRMED',
    }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  return NextResponse.json(
    { profile: profilePayload(verifiedUser, auth.editor.role), code: 'SAVED' },
    { headers: { 'Cache-Control': 'no-store', 'X-BBK-Build-SHA': process.env.BBK_BUILD_SHA ?? 'unknown' } },
  );
}
