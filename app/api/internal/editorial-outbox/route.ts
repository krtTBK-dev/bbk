import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createEmailSender, getEmailProviderConfiguration } from '@/lib/editorial/email-provider';
import { performEditorialOutboxOperation, type EditorialInvitation, type EditorialOutboxRow } from '@/lib/editorial/auth-outbox-operation';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const LEASE_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function retryComplaintDelayMs(attempt: number) {
  return Math.min(30_000 * (2 ** Math.max(0, attempt - 1)), 4 * 60_000);
}

function complaintFailure(error: unknown): { code: string; retryable: boolean } {
  if (error && typeof error === 'object' && 'retryable' in error && 'code' in error
      && typeof error.retryable === 'boolean' && typeof error.code === 'string') {
    return { code: error.code.slice(0, 80).replace(/[^a-zA-Z0-9_-]/g, '_'), retryable: error.retryable };
  }
  return { code: 'internal_transient', retryable: true };
}

function isConfirmedComplaintProviderRejection(code: string) {
  return code === 'gmail_apps_script_rejected' || code.startsWith('gmail_apps_script_rejected_');
}


function isAuthorized(request: Request) {
  const expected = process.env.BBK_EDITORIAL_OUTBOX_SECRET;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected); const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Server-only batch worker. It can only act on database-created outbox rows. */
export async function POST(request: Request) {
  if (!process.env.BBK_EDITORIAL_OUTBOX_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Outbox worker belum dikonfigurasi.' }, { status: 503 });
  }
  if (!isAuthorized(request)) return NextResponse.json({ error: 'Tidak dibenarkan.' }, { status: 401 });
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) return NextResponse.json({ error: 'NEXT_PUBLIC_SITE_URL diperlukan untuk pautan jemputan.' }, { status: 503 });
  let admin;
  try { admin = createSupabaseAdminClient(); }
  catch { return NextResponse.json({ error: 'Supabase Admin tidak tersedia.' }, { status: 503 }); }

  const staleBefore = new Date(Date.now() - LEASE_MS).toISOString();
  const [pendingResult, staleResult] = await Promise.all([
    admin.from('editorial_auth_outbox').select('id,invitation_id,user_id,operation,state,attempts,updated_at')
      .eq('state', 'pending').order('id', { ascending: true }).limit(10),
    admin.from('editorial_auth_outbox').select('id,invitation_id,user_id,operation,state,attempts,updated_at')
      .eq('state', 'processing').lt('updated_at', staleBefore).order('id', { ascending: true }).limit(10),
  ]);
  if (pendingResult.error || staleResult.error) return NextResponse.json({ error: 'Outbox tidak dapat dibaca.' }, { status: 503 });
  const rows = [...(pendingResult.data ?? []), ...(staleResult.data ?? [])];

  let completed = 0;
  let failed = 0;
  let reclaimed = 0;
  let claimed = 0;
  for (const row of rows) {
    const timestamp = new Date().toISOString();
    if (row.state === 'processing' && row.operation === 'send_invitation') {
      // Email delivery can succeed while an HTTP response is lost. Never replay
      // an ambiguous invitation automatically; surface it for Auth-user review.
      const { data, error } = await admin.from('editorial_auth_outbox').update({ state: 'failed', updated_at: timestamp })
        .eq('id', row.id).eq('state', 'processing').eq('updated_at', row.updated_at).select('id').maybeSingle();
      if (!error && data) { reclaimed += 1; failed += 1; }
      continue;
    }
    if (row.state === 'processing' && row.attempts >= MAX_ATTEMPTS) {
      const { data, error } = await admin.from('editorial_auth_outbox').update({ state: 'failed', updated_at: timestamp })
        .eq('id', row.id).eq('state', 'processing').eq('updated_at', row.updated_at).select('id').maybeSingle();
      if (!error && data) { reclaimed += 1; failed += 1; }
      continue;
    }

    // Conditional update is the lease claim. updated_at equality prevents two
    // workers from reclaiming the same stale processing row.
    let claimQuery = admin.from('editorial_auth_outbox').update({ state: 'processing', attempts: row.attempts + 1, updated_at: timestamp })
      .eq('id', row.id).eq('state', row.state);
    if (row.state === 'processing') claimQuery = claimQuery.eq('updated_at', row.updated_at);
    const { data: claim, error: claimError } = await claimQuery.select('id').maybeSingle();
    if (claimError || !claim) continue;
    claimed += 1;
    if (row.state === 'processing') reclaimed += 1;

    try {
      let invitation: EditorialInvitation | null = null;
      if (row.operation === 'send_invitation' && row.invitation_id) {
        const { data, error } = await admin.from('editorial_invitations')
          .select('id,email,status,expires_at').eq('id', row.invitation_id).maybeSingle();
        if (error) throw error;
        invitation = data;
      }
      const provider = {
        inviteUserByEmail: async (email: string, options: { redirectTo: string; data: { bbk_invitation_id: string } }) => {
          const { error } = await admin.auth.admin.inviteUserByEmail(email, options);
          if (error) throw error;
        },
        setLoginBanned: async (userId: string, banned: boolean) => {
          const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: banned ? '876000h' : 'none' });
          if (error) throw error;
        },
      };
      await performEditorialOutboxOperation(
        row as EditorialOutboxRow,
        invitation,
        provider,
        siteUrl,
      );
      const { error: finishError } = await admin.from('editorial_auth_outbox').update({
        state: 'completed', completed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('id', row.id).eq('state', 'processing');
      if (finishError) throw finishError;
      completed += 1;
    } catch {
      const retryable = row.operation === 'disable_login' || row.operation === 'enable_login';
      const nextState = retryable && row.attempts + 1 < MAX_ATTEMPTS ? 'pending' : 'failed';
      const { error } = await admin.from('editorial_auth_outbox').update({ state: nextState, updated_at: new Date().toISOString() })
        .eq('id', row.id).eq('state', 'processing');
      if (!error && nextState === 'failed') failed += 1;
    }
  }

  // Dispatch complaint notifications from the transactional outbox.
  // Staging deliberately has no production Gmail credential: rows remain pending
  // for test cleanup. Production fails closed if its provider is not configured.
  const complaintNow = new Date();
  const complaintStaleBefore = new Date(complaintNow.getTime() - LEASE_MS).toISOString();
  const [complaintPendingResult, complaintStaleResult] = await Promise.all([
    admin.from('editorial_complaint_notification_outbox')
      .select('id,complaint_id,state,attempts,next_attempt_at,updated_at,delivery_started_at')
      .eq('state', 'pending').lte('next_attempt_at', complaintNow.toISOString())
      .order('id', { ascending: true }).limit(10),
    admin.from('editorial_complaint_notification_outbox')
      .select('id,complaint_id,state,attempts,next_attempt_at,updated_at,delivery_started_at')
      .eq('state', 'processing').lt('updated_at', complaintStaleBefore)
      .order('id', { ascending: true }).limit(10),
  ]);
  if (complaintPendingResult.error || complaintStaleResult.error) {
    return NextResponse.json({ error: 'Antrean notifikasi aduan tidak dapat dibaca.' }, { status: 503 });
  }
  const complaintRows = [...(complaintPendingResult.data ?? []), ...(complaintStaleResult.data ?? [])];
  let complaintDeferred = 0;
  if (complaintRows.length > 0) {
    let emailSender: ReturnType<typeof createEmailSender> | null = null;
    const production = process.env.BBK_DEPLOYMENT_ENVIRONMENT === 'production';
    const anyEmailConfig = Boolean(process.env.BBK_EMAIL_PROVIDER
      || process.env.BBK_GMAIL_APPS_SCRIPT_URL || process.env.BBK_GMAIL_APPS_SCRIPT_SECRET);
    try {
      emailSender = createEmailSender(getEmailProviderConfiguration());
    } catch {
      if (production || anyEmailConfig) {
        return NextResponse.json({ error: 'Provider e-mel aduan tidak dikonfigurasi dengan sah.' }, { status: 503 });
      }
      complaintDeferred = complaintRows.length;
    }

    if (emailSender) {
      for (const candidate of complaintRows) {
        const { data: claimResult, error: claimError } = await admin.rpc(
          'claim_editorial_complaint_notification_outbox', { p_id: candidate.id },
        );
        if (claimError) {
          return NextResponse.json({ error: 'Antrean notifikasi aduan tidak dapat dituntut dengan selamat.' }, { status: 503 });
        }
        if (!claimResult) continue;
        const claim = claimResult as {
          outcome?: string;
          reclaimed?: boolean;
          row?: {
            id: number;
            complaint_id: string;
            state: string;
            attempts: number;
            updated_at: string;
            delivery_started_at: string | null;
          };
        };
        if (claim.outcome === 'failed_attempt_limit' || claim.outcome === 'failed_ambiguous_delivery') {
          failed += 1;
          continue;
        }
        if (claim.outcome !== 'claimed' || !claim.row || claim.row.state !== 'processing'
            || typeof claim.row.updated_at !== 'string' || typeof claim.row.complaint_id !== 'string') {
          return NextResponse.json({ error: 'Antrean notifikasi aduan memberikan tuntutan kerja tidak sah.' }, { status: 503 });
        }

        const row = claim.row;
        const leaseToken = row.updated_at;
        let emailDeliveryStarted = Boolean(row.delivery_started_at);
        claimed += 1;
        if (claim.reclaimed) reclaimed += 1;

        try {
          const { data: complaint, error: complaintError } = await admin.from('editorial_complaints')
            .select('reference_number,name,contact,subject,message,created_at')
            .eq('id', row.complaint_id).maybeSingle();
          if (complaintError) throw { code: 'complaint_notification_source_transient', retryable: true };
          if (!complaint) throw { code: 'complaint_notification_source_missing', retryable: false };

          if (!row.delivery_started_at) {
            const { data: started, error: startError } = await admin.from('editorial_complaint_notification_outbox')
              .update({ delivery_started_at: new Date().toISOString() })
              .eq('id', row.id).eq('state', 'processing').eq('updated_at', leaseToken)
              .is('delivery_started_at', null).select('id').maybeSingle();
            if (startError) throw { code: 'complaint_notification_start_transient', retryable: true };
            emailDeliveryStarted = Boolean(started);
            if (!emailDeliveryStarted) throw { code: 'complaint_notification_lease_lost', retryable: true };
          }

          await emailSender.sendComplaintNotification({
            idempotencyKey: `bbk-complaint-notification-${row.id}`,
            complaint: {
              id: complaint.reference_number,
              name: complaint.name,
              contact: complaint.contact,
              subject: complaint.subject,
              message: complaint.message,
              createdAt: complaint.created_at,
            },
          });

          const completedAt = new Date().toISOString();
          const { data: finished, error: finishError } = await admin.from('editorial_complaint_notification_outbox').update({
            state: 'completed', completed_at: completedAt, updated_at: completedAt,
            failure_code: null, next_attempt_at: null, delivery_started_at: null,
          }).eq('id', row.id).eq('state', 'processing').eq('updated_at', leaseToken)
            .select('id').maybeSingle();
          if (finishError || !finished) throw { code: 'complaint_notification_finalize_transient', retryable: true };
          completed += 1;
        } catch (error) {
          const failure = complaintFailure(error);
          const willRetry = failure.retryable && row.attempts < MAX_ATTEMPTS;
          const failedAt = new Date();
          const update = {
            state: willRetry ? 'pending' : 'failed',
            failure_code: !willRetry && emailDeliveryStarted && !isConfirmedComplaintProviderRejection(failure.code)
              ? 'delivery_ambiguous' : failure.code,
            next_attempt_at: willRetry
              ? new Date(failedAt.getTime() + retryComplaintDelayMs(row.attempts)).toISOString() : null,
            updated_at: failedAt.toISOString(),
            ...(willRetry ? {} : {
              ...(isConfirmedComplaintProviderRejection(failure.code) ? { delivery_started_at: null } : {}),
            }),
          };
          const { data: transitioned, error: transitionError } =
            await admin.from('editorial_complaint_notification_outbox').update(update)
              .eq('id', row.id).eq('state', 'processing').eq('updated_at', leaseToken)
              .select('id').maybeSingle();
          if (!transitionError && transitioned && !willRetry) failed += 1;
        }
      }
    }
  }

  return NextResponse.json({ claimed, reclaimed, completed, failed, complaintDeferred }, { headers: { 'Cache-Control': 'no-store' } });
}
