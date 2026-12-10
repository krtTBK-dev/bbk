import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import { runEditorialRpc } from '@/lib/editorial/rpc';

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
  const outcome = await runEditorialRpc(() => auth.editor.supabase.auth.updateUser({
    data: { ...auth.editor.user.user_metadata, display_name: displayName },
  }));
  const savedUser = outcome.ok && outcome.data && typeof outcome.data === 'object' && 'user' in outcome.data
    ? outcome.data.user as Parameters<typeof profilePayload>[0] | null
    : null;
  if (!savedUser) {
    return NextResponse.json({ error: 'Pangkalan data profil Supabase gagal menyimpan perubahan.', code: 'DATABASE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  // Auth's update response is not the final acceptance condition. Read the
  // account back from Auth and return success only when the new name is visible.
  const verification = await runEditorialRpc(() => auth.editor.supabase.auth.getUser());
  const verifiedUser = verification.ok && verification.data && typeof verification.data === 'object' && 'user' in verification.data
    ? (verification.data as { user?: Parameters<typeof profilePayload>[0] | null }).user ?? null
    : null;
  if (!verifiedUser || verifiedUser.user_metadata?.display_name !== displayName) {
    return NextResponse.json({
      error: 'Supabase Auth belum mengesahkan nama paparan baharu selepas simpanan.',
      code: 'PROFILE_NOT_CONFIRMED',
    }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  return NextResponse.json({ profile: profilePayload(verifiedUser, auth.editor.role), code: 'SAVED' }, { headers: { 'Cache-Control': 'no-store' } });
}
