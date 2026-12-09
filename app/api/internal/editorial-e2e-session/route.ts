import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSameOriginMutation } from '@/lib/security/request-origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const stagingProjectRef = 'xoilwpfffnhzemvftwxs';
const stagingWorkerHost = 'bbk-editorial-staging.krtbukitkepayang.workers.dev';
const productionChiefEmail = 'krtbukitkepayang@gmail.com';
const noStore = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };

function authorized(request: Request) {
  const expected = process.env.BBK_INITIAL_CHIEF_BOOTSTRAP_SECRET;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Internal staging test helper: creates a fresh one-time session for the active staging Chief only. */
export async function POST(request: Request) {
  const projectRef = process.env.NEXT_PUBLIC_SUPABASE_URL?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co$/i)?.[1];
  const requestHost = new URL(request.url).hostname.toLowerCase();
  if (process.env.BBK_DEPLOYMENT_ENVIRONMENT !== 'staging'
      || projectRef !== stagingProjectRef
      || requestHost !== stagingWorkerHost
      || !editorialRbacV2Enabled()) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404, headers: noStore });
  }
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403, headers: noStore });
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });

  try {
    const admin = createSupabaseAdminClient();
    const { data: chiefs, error: roleError } = await admin.from('editorial_roles')
      .select('user_id').eq('role', 'chief_editor').eq('status', 'active');
    if (roleError || !Array.isArray(chiefs) || chiefs.length !== 1) {
      return NextResponse.json({ error: 'Exactly one active staging Chief Editor is required.' }, { status: 409, headers: noStore });
    }
    const { data: userData, error: userError } = await admin.auth.admin.getUserById(chiefs[0].user_id);
    const user = userData?.user;
    if (userError || !user?.email || !user.email_confirmed_at
        || user.email.toLowerCase() === productionChiefEmail) {
      return NextResponse.json({ error: 'The staging Chief identity failed validation.' }, { status: 409, headers: noStore });
    }
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: user.email,
    });
    if (linkError || !link?.properties?.hashed_token) {
      return NextResponse.json({ error: 'A temporary staging session could not be generated.' }, { status: 503, headers: noStore });
    }

    const supabase = await createSupabaseServerClient();
    const { data: verified, error: verifyError } = await supabase.auth.verifyOtp({
      token_hash: link.properties.hashed_token,
      type: 'magiclink',
    });
    if (verifyError || verified.user?.id !== user.id || !verified.session) {
      return NextResponse.json({ error: 'The temporary staging Chief session could not be verified.' }, { status: 401, headers: noStore });
    }
    const { data: ownRole, error: ownRoleError } = await supabase.from('editorial_roles')
      .select('role,status').eq('user_id', user.id).maybeSingle();
    if (ownRoleError || ownRole?.role !== 'chief_editor' || ownRole.status !== 'active') {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      return NextResponse.json({ error: 'The temporary session does not have active Chief authority.' }, { status: 403, headers: noStore });
    }
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: 'Temporary staging session creation is unavailable.' }, { status: 503, headers: noStore });
  }
}
