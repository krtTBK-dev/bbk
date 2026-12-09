import { createClient } from '@supabase/supabase-js';

/**
 * Create a short-lived, local CI session for the one active Chief Editor in the
 * pinned non-production staging project. This does not change any password,
 * send email, provision users, or globally revoke another browser session.
 */
export async function createActiveChiefSession({
  supabaseUrl,
  anonKey,
  serviceRoleKey,
  expectedProjectRef,
}) {
  const parsed = new URL(supabaseUrl);
  if (parsed.protocol !== 'https:' || parsed.hostname !== (expectedProjectRef + '.supabase.co')
      || !expectedProjectRef || expectedProjectRef === 'mplzoqudbzrevhehghbc') {
    throw new Error('Active Chief session helper refused a non-matching or production Supabase target.');
  }
  if (!anonKey || !serviceRoleKey) throw new Error('Staging Auth keys are required for the temporary acceptance session.');

  const admin = createClient(parsed.origin, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const client = createClient(parsed.origin, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data: roles, error: rolesError } = await admin.from('editorial_roles')
    .select('user_id').eq('role', 'chief_editor').eq('status', 'active');
  if (rolesError || !Array.isArray(roles) || roles.length !== 1) {
    throw new Error('Staging must contain exactly one active Chief Editor before acceptance can run.');
  }

  const { data: userResult, error: userError } = await admin.auth.admin.getUserById(roles[0].user_id);
  const user = userResult?.user;
  if (userError || !user?.email || !user.email_confirmed_at
      || user.email.trim().toLowerCase() === 'krtbukitkepayang@gmail.com') {
    throw new Error('The active staging Chief identity is missing, unconfirmed, or matches the production identity.');
  }

  const { data: generated, error: generateError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email: user.email,
  });
  const tokenHash = generated?.properties?.hashed_token;
  if (generateError || !tokenHash) throw new Error('Supabase could not issue the one-time staging Chief test session.');

  const { data: verified, error: verifyError } = await client.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'magiclink',
  });
  if (verifyError || !verified.session || verified.user?.id !== user.id
      || verified.user.email?.toLowerCase() !== user.email.toLowerCase()) {
    throw new Error('The temporary staging Chief session could not be verified.');
  }

  const { data: ownRole, error: ownRoleError } = await client.from('editorial_roles')
    .select('role,status').eq('user_id', user.id).maybeSingle();
  if (ownRoleError || ownRole?.role !== 'chief_editor' || ownRole.status !== 'active') {
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    throw new Error('Temporary Chief session lacks an active Chief Editor role.');
  }

  return { client, user: verified.user, session: verified.session };
}
