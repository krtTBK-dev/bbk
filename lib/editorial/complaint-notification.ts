import { EmailDeliveryError, EmailProviderConfigurationError, OFFICIAL_GMAIL_ADDRESS } from './email-provider.ts';
import type { ComplaintNotification, EmailSender } from './email-provider.ts';

export type ComplaintSubmission = {
  submissionKey: string;
  name: string;
  contact: string;
  subject: string;
  message: string;
};

export type ComplaintClaim = ComplaintNotification & {
  attempts: number;
  leaseToken: string;
};

export type ComplaintNotificationStore = {
  insert(submission: ComplaintSubmission): Promise<{ id: string; notificationStatus: string; duplicate: boolean }>;
  claim(id: string): Promise<ComplaintClaim | null>;
  markSent(claim: ComplaintClaim, sentAt: string): Promise<boolean>;
  markFailure(claim: ComplaintClaim, update: {
    status: 'pending' | 'failed';
    nextAttemptAt: string | null;
    errorCode: string;
    updatedAt: string;
  }): Promise<boolean>;
};

export type ComplaintNotificationOutcome = 'sent' | 'queued' | 'failed';

export function getComplaintRetryDelayMs(attempt: number) {
  return Math.min(30_000 * (2 ** Math.max(0, attempt - 1)), 10 * 60_000);
}

function getSafeFailure(error: unknown) {
  if (error instanceof EmailDeliveryError) return { code: error.code, retryable: error.retryable };
  if (error instanceof EmailProviderConfigurationError) return { code: 'email_configuration', retryable: true };
  return { code: 'notification_internal', retryable: true };
}

/** Persist first; every later mail/provider failure is represented in notification state, never a lost complaint. */
export async function processComplaintNotification(
  store: ComplaintNotificationStore,
  id: string,
  createSender: () => EmailSender,
  now = Date.now(),
): Promise<ComplaintNotificationOutcome> {
  const claim = await store.claim(id);
  if (!claim) return 'queued';
  try {
    const sender = createSender();
    await sender.sendComplaintNotification({
      idempotencyKey: `bbk-complaint-${claim.id}`,
      complaint: {
        id: claim.id,
        name: claim.name,
        contact: claim.contact,
        subject: claim.subject,
        message: claim.message,
        createdAt: claim.createdAt,
      },
    });
    const sentAt = new Date(now).toISOString();
    const finalized = await store.markSent(claim, sentAt);
    return finalized ? 'sent' : 'queued';
  } catch (error) {
    const failure = getSafeFailure(error);
    const willRetry = failure.retryable && claim.attempts < 5;
    const updatedAt = new Date(now).toISOString();
    const persisted = await store.markFailure(claim, {
      status: willRetry ? 'pending' : 'failed',
      nextAttemptAt: willRetry ? new Date(now + getComplaintRetryDelayMs(claim.attempts)).toISOString() : null,
      errorCode: failure.code,
      updatedAt,
    });
    return !persisted ? 'queued' : willRetry ? 'queued' : 'failed';
  }
}

export async function submitComplaintAndNotify(
  store: ComplaintNotificationStore,
  submission: ComplaintSubmission,
  createSender: () => EmailSender,
  now = Date.now(),
): Promise<{ id: string; notificationStatus: ComplaintNotificationOutcome; duplicate: boolean }> {
  const stored = await store.insert(submission);
  try {
    const outcome = await processComplaintNotification(store, stored.id, createSender, now);
    return {
      id: stored.id,
      notificationStatus: stored.notificationStatus === 'sent' && outcome !== 'failed' ? 'sent' : outcome,
      duplicate: stored.duplicate,
    };
  } catch {
    // The complaint insert has already committed. A later cron claim can recover the notification.
    return { id: stored.id, notificationStatus: 'queued', duplicate: stored.duplicate };
  }
}

export const complaintNotificationRecipient = OFFICIAL_GMAIL_ADDRESS;
