export type EditorialOutboxRow = {
  operation: 'send_invitation' | 'disable_login' | 'enable_login';
  invitation_id: string | null;
  user_id: string | null;
};

export type EditorialInvitation = {
  id: string;
  email: string;
  status: string;
  expires_at: string;
};

export type EditorialAuthProvider = {
  inviteUserByEmail(email: string, options: { redirectTo: string; data: { bbk_invitation_id: string } }): Promise<void>;
  setLoginBanned(userId: string, banned: boolean): Promise<void>;
};

/** Auth Admin adapter boundary. Tests inject a sink; production injects Supabase Admin. */
export async function performEditorialOutboxOperation(
  row: EditorialOutboxRow,
  invitation: EditorialInvitation | null,
  provider: EditorialAuthProvider,
  siteUrl: string,
  now = Date.now(),
) {
  if (row.operation === 'send_invitation') {
    if (!row.invitation_id || !invitation || invitation.id !== row.invitation_id
        || invitation.status !== 'pending' || Date.parse(invitation.expires_at) <= now
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitation.email)) {
      throw new Error('Invitation is absent, expired, invalid or no longer pending.');
    }
    const base = siteUrl.replace(/\/$/, '');
    let redirectTo: URL;
    try { redirectTo = new URL('/auth/callback?next=/onboarding', base); }
    catch { throw new Error('A valid site URL is required for an invitation redirect.'); }
    await provider.inviteUserByEmail(invitation.email, {
      redirectTo: redirectTo.toString(),
      // This is an opaque DB lookup ID, not a role claim. The RPC validates the
      // signed Auth email, invitation target role, expiry and one-time status.
      data: { bbk_invitation_id: invitation.id },
    });
    return;
  }
  if ((row.operation === 'disable_login' || row.operation === 'enable_login') && row.user_id) {
    await provider.setLoginBanned(row.user_id, row.operation === 'disable_login');
    return;
  }
  throw new Error('Outbox operation has incomplete or unsupported target fields.');
}
