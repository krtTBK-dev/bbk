const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Optional internal worker scope; malformed values must never fall back to batch mode. */
export function parseOutboxInvitationScope(value) {
  const normalized = typeof value === 'string' ? value.trim() : '';
  if (!normalized) return null;
  if (!UUID.test(normalized)) throw new Error('Invalid invitation scope.');
  return normalized.toLowerCase();
}

/** Restrict scoped provisioning to a single invitation; never include user-ban rows. */
export function applyOutboxInvitationScope(query, invitationId) {
  if (!invitationId) return query;
  return query.eq('invitation_id', invitationId).eq('operation', 'send_invitation');
}
