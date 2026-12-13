import { createSupabaseServerClient } from './server';

export type EditorialEditorRole = 'chief_editor' | 'assistant_chief_editor';
export type EditorialAccessRole = EditorialEditorRole | 'journalist';

export async function getAuthenticatedEditorialIdentity() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !user.email_confirmed_at || !user.email) return null;

  const { data: role, error: roleError } = await supabase
    .from('editorial_roles')
    .select('role,status')
    .eq('user_id', user.id)
    .maybeSingle();

  if (roleError || !role
      || !(['chief_editor', 'assistant_chief_editor', 'journalist'] as string[]).includes(role.role)
      || !(['active', 'pending_approval'] as string[]).includes(role.status)) return null;

  return {
    supabase,
    user,
    role: role.role as EditorialAccessRole,
    status: role.status as 'active' | 'pending_approval',
  };
}

export async function getEditorialMfaState(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  const [{ data: factorData, error: factorError }, { data: assuranceData, error: assuranceError }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  if (factorError || assuranceError) {
    throw new Error('Status MFA tidak dapat disahkan daripada Supabase Auth.');
  }

  const verifiedTotp = (factorData?.totp ?? []).filter((factor) => factor.status === 'verified');
  return {
    hasVerifiedTotp: verifiedTotp.length > 0,
    currentLevel: assuranceData?.currentLevel ?? 'aal1',
    nextLevel: assuranceData?.nextLevel ?? 'aal1',
  };
}

/**
 * Resolve editor authority from the confirmed Auth identity, database role and
 * a verified TOTP session. Password-only (AAL1) sessions never enter editor APIs.
 */
export async function getVerifiedEditor() {
  const identity = await getAuthenticatedEditorialIdentity();
  if (!identity || identity.status !== 'active'
      || (identity.role !== 'chief_editor' && identity.role !== 'assistant_chief_editor')) return null;

  try {
    const mfa = await getEditorialMfaState(identity.supabase);
    if (!mfa.hasVerifiedTotp || mfa.currentLevel !== 'aal2') return null;
    return {
      supabase: identity.supabase,
      user: identity.user,
      role: identity.role,
    };
  } catch {
    return null;
  }
}
