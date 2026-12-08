import type { createSupabaseAdminClient } from './admin';
import type { ComplaintClaim, ComplaintNotificationStore, ComplaintSubmission } from '@/lib/editorial/complaint-notification';

type Admin = ReturnType<typeof createSupabaseAdminClient>;

/** Admin-only persistence adapter. Anonymous callers never receive this client or query access. */
export function createEditorialComplaintStore(admin: Admin): ComplaintNotificationStore {
  return {
    async insert(submission: ComplaintSubmission) {
      const { data, error } = await admin.from('editorial_complaints').insert({
        submission_key: submission.submissionKey,
        name: submission.name,
        contact: submission.contact,
        subject: submission.subject,
        message: submission.message,
      }).select('id,notification_status').single();
      if (error?.code === '23505') {
        const existing = await admin.from('editorial_complaints').select('id,notification_status')
          .eq('submission_key', submission.submissionKey).maybeSingle();
        if (existing.error || !existing.data) throw new Error('complaint_dedupe_lookup_failed');
        return { id: existing.data.id as string, notificationStatus: existing.data.notification_status as string, duplicate: true };
      }
      if (error || !data) throw new Error('complaint_persist_failed');
      return { id: data.id as string, notificationStatus: data.notification_status as string, duplicate: false };
    },
    async claim(id) {
      const { data, error } = await admin.rpc('claim_bbk_complaint_notification', { p_id: id });
      if (error) throw new Error('complaint_claim_failed');
      const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
      if (!row) return null;
      if (typeof row.id !== 'string' || typeof row.name !== 'string' || typeof row.contact !== 'string'
          || typeof row.subject !== 'string' || typeof row.message !== 'string'
          || typeof row.created_at !== 'string' || typeof row.attempts !== 'number' || typeof row.lease_token !== 'string') {
        throw new Error('complaint_claim_invalid');
      }
      return {
        id: row.id, name: row.name, contact: row.contact, subject: row.subject, message: row.message,
        createdAt: row.created_at, attempts: row.attempts, leaseToken: row.lease_token,
      } satisfies ComplaintClaim;
    },
    async markSent(claim, sentAt) {
      const { data, error } = await admin.from('editorial_complaints').update({
        notification_status: 'sent', notification_sent_at: sentAt, notification_error_code: null,
        notification_lease_token: null, notification_lease_expires_at: null, updated_at: sentAt,
      }).eq('id', claim.id).eq('notification_lease_token', claim.leaseToken).select('id').maybeSingle();
      if (error) throw new Error('complaint_finalize_failed');
      return Boolean(data);
    },
    async markFailure(claim, update) {
      const { data, error } = await admin.from('editorial_complaints').update({
        notification_status: update.status,
        notification_next_attempt_at: update.nextAttemptAt,
        notification_error_code: update.errorCode,
        notification_lease_token: null,
        notification_lease_expires_at: null,
        updated_at: update.updatedAt,
      }).eq('id', claim.id).eq('notification_lease_token', claim.leaseToken).select('id').maybeSingle();
      if (error) throw new Error('complaint_retry_state_failed');
      return Boolean(data);
    },
  };
}
