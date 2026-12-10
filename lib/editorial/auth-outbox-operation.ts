import type { EmailSender } from './email-provider';

export class EditorialOutboxError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  constructor(code: string, retryable: boolean) {
    super('Editorial outbox operation failed.');
    this.name = 'EditorialOutboxError';
    this.code = code;
    this.retryable = retryable;
  }
}

export type EditorialOutboxRow = {
  id: number;
  operation: 'send_invitation' | 'disable_login' | 'enable_login';
  invitation_id: string | null;
  user_id: string | null;
  attempts: number;
  delivery_payload?: unknown;
};

export type EditorialInvitation = {
  id: string;
  email: string;
  target_role: 'chief_editor' | 'assistant_chief_editor' | 'journalist';
  status: string;
  expires_at: string;
};

export type InvitationDeliveryPayload = {
  invitationId: string;
  email: string;
  targetRole: EditorialInvitation['target_role'];
  actionLink: string;
};

export type EditorialAuthProvider = {
  generateInvitationLink(email: string, options: { redirectTo: string; data: { bbk_invitation_id: string } }): Promise<string>;
  setLoginBanned(userId: string, banned: boolean): Promise<void>;
};

export type OutboxDeliveryState = 'pending' | 'processing' | 'completed' | 'failed';

export function isConfirmedProviderRejection(code: string): boolean {
  return code.startsWith('provider_rejected_')
    || code.startsWith('gmail_apps_script_rejected_')
    || code === 'gmail_apps_script_rejected';
}

export function getOutboxFailure(error: unknown): { code: string; retryable: boolean } {
  if (error && typeof error === 'object' && 'retryable' in error && 'code' in error
      && typeof error.retryable === 'boolean' && typeof error.code === 'string') {
    return { code: error.code.slice(0, 80).replace(/[^a-zA-Z0-9_-]/g, '_'), retryable: error.retryable };
  }
  return { code: 'internal_transient', retryable: true };
}

function validOnboardingActionLink(value: string, siteUrl: URL) {
  try {
    const link = new URL(value);
    return link.protocol === 'https:' && link.origin === siteUrl.origin && link.pathname === '/auth/callback'
      && Boolean(link.searchParams.get('token_hash'))
      && ['invite', 'magiclink'].includes(link.searchParams.get('type') ?? '')
      && link.searchParams.get('next') === '/onboarding';
  } catch { return false; }
}

function parseStoredPayload(value: unknown): InvitationDeliveryPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  if (typeof payload.invitationId !== 'string' || typeof payload.email !== 'string'
      || typeof payload.targetRole !== 'string' || typeof payload.actionLink !== 'string') return null;
  if (!['chief_editor', 'assistant_chief_editor', 'journalist'].includes(payload.targetRole)) return null;
  try {
    const url = new URL(payload.actionLink);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
  } catch { return null; }
  return payload as InvitationDeliveryPayload;
}

/**
 * Generate and durably store the bearer link before provider delivery. The
 * stable delivery id and immutable payload make ambiguous retries safe to
 * repeat without generating a second bearer link or duplicate invitation.
 */
export async function performEditorialOutboxOperation(
  row: EditorialOutboxRow,
  invitation: EditorialInvitation | null,
  auth: EditorialAuthProvider,
  email: EmailSender,
  siteUrl: string,
  persistPayload: (payload: InvitationDeliveryPayload) => Promise<boolean>,
  markDeliveryStarted: () => Promise<boolean>,
  now = Date.now(),
): Promise<void> {
  if (row.operation === 'send_invitation') {
    if (!row.invitation_id || !invitation || invitation.id !== row.invitation_id
        || invitation.status !== 'pending' || Date.parse(invitation.expires_at) <= now
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitation.email)) {
      throw new EditorialOutboxError('invitation_unavailable', false);
    }
    const base = new URL(siteUrl);
    if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/') {
      throw new EditorialOutboxError('site_url_invalid', false);
    }
    const redirectTo = new URL('/auth/callback?next=/onboarding', base).toString();
    let payload: InvitationDeliveryPayload;
    if (row.delivery_payload !== null && row.delivery_payload !== undefined) {
      const stored = parseStoredPayload(row.delivery_payload);
      if (!stored || stored.invitationId !== invitation.id || stored.email !== invitation.email
          || stored.targetRole !== invitation.target_role || !validOnboardingActionLink(stored.actionLink, base)) {
        throw new EditorialOutboxError('delivery_payload_invalid', false);
      }
      payload = stored;
    } else {
      const actionLink = await auth.generateInvitationLink(invitation.email, {
        redirectTo,
        data: { bbk_invitation_id: invitation.id },
      });
      if (!validOnboardingActionLink(actionLink, base)) throw new EditorialOutboxError('auth_link_invalid', false);
      payload = { invitationId: invitation.id, email: invitation.email, targetRole: invitation.target_role, actionLink };
      const persisted = await persistPayload(payload);
      if (!persisted) throw new EditorialOutboxError('outbox_lease_lost', true);
    }
    const started = await markDeliveryStarted();
    if (!started) throw new EditorialOutboxError('outbox_lease_lost', true);
    await email.sendInvitation({
      idempotencyKey: `bbk-editorial-outbox-${row.id}`,
      to: payload.email,
      actionLink: payload.actionLink,
      targetRole: payload.targetRole,
    });
    return;
  }
  if ((row.operation === 'disable_login' || row.operation === 'enable_login') && row.user_id) {
    await auth.setLoginBanned(row.user_id, row.operation === 'disable_login');
    return;
  }
  throw new EditorialOutboxError('outbox_target_invalid', false);
}
