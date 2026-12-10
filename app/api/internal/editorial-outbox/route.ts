import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { createEmailSender, getEmailProviderConfiguration, EmailProviderConfigurationError } from '@/lib/editorial/email-provider';
import { getOutboxFailure, isConfirmedProviderRejection, performEditorialOutboxOperation, type EditorialInvitation, type EditorialOutboxRow, type InvitationDeliveryPayload } from '@/lib/editorial/auth-outbox-operation';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { getPublicSiteUrl } from '@/lib/site-url';
import { applyOutboxInvitationScope, parseOutboxInvitationScope } from '@/lib/editorial/outbox-scope.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const LEASE_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MIN_SECRET_BYTES = 32;

function isAuthorized(request: Request) {
  const expected = process.env.BBK_EDITORIAL_OUTBOX_SECRET;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected); const b = Buffer.from(supplied);
  return a.length >= MIN_SECRET_BYTES && a.length === b.length && timingSafeEqual(a, b);
}

function safeAuthFailure(error: { status?: number; name?: string }) {
  const status = error.status ?? 0;
  const transient = status === 0 || status === 408 || status === 429 || status >= 500;
  return {
    code: transient ? (status ? `auth_http_${status}` : 'auth_network') : `auth_rejected_${status || 'request'}`,
    retryable: transient,
  };
}

function retryDelayMs(attempt: number) {
  // Attempts are incremented at claim time: 30s, 1m, 2m and 4m; total remains
  // inside the email provider's idempotency window.
  return Math.min(30_000 * (2 ** Math.max(0, attempt - 1)), 4 * 60_000);
}

/** Server-only worker. All provider calls are bounded; no row data or secrets are logged. */
export async function POST(request: Request) {
  if (!editorialRbacV2Enabled()) {
    return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!process.env.BBK_EDITORIAL_OUTBOX_SECRET
      || Buffer.byteLength(process.env.BBK_EDITORIAL_OUTBOX_SECRET) < MIN_SECRET_BYTES
      || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Outbox worker belum dikonfigurasi.' }, { status: 503 });
  }
  if (!isAuthorized(request)) return NextResponse.json({ error: 'Tidak dibenarkan.' }, { status: 401 });
  let scopedInvitationId: string | null;
  try { scopedInvitationId = parseOutboxInvitationScope(request.headers.get('x-bbk-editorial-outbox-invitation-id')); }
  catch { return NextResponse.json({ error: 'Skop jemputan outbox tidak sah.' }, { status: 400 }); }

  const siteUrl = getPublicSiteUrl();
  if (!siteUrl) return NextResponse.json({ error: 'NEXT_PUBLIC_SITE_URL mesti URL HTTPS sah khusus untuk deployment ini.' }, { status: 503 });
  let emailSender;
  try { emailSender = createEmailSender(getEmailProviderConfiguration()); }
  catch (error) {
    if (error instanceof EmailProviderConfigurationError) {
      return NextResponse.json({ error: 'Provider e-mel belum dikonfigurasi dengan sah.' }, { status: 503 });
    }
    return NextResponse.json({ error: 'Provider e-mel tidak tersedia.' }, { status: 503 });
  }

  let admin;
  try { admin = createSupabaseAdminClient(); }
  catch { return NextResponse.json({ error: 'Supabase Admin tidak tersedia.' }, { status: 503 }); }

  const now = new Date();
  const staleBefore = new Date(now.getTime() - LEASE_MS).toISOString();
  const [pendingResult, staleResult] = await Promise.all([
    (() => {
      let query = admin.from('editorial_auth_outbox').select('id,invitation_id,user_id,operation,state,attempts,updated_at')
        .eq('state', 'pending').lte('next_attempt_at', now.toISOString());
      query = applyOutboxInvitationScope(query, scopedInvitationId);
      return query.order('id', { ascending: true }).limit(10);
    })(),
    (() => {
      let query = admin.from('editorial_auth_outbox').select('id,invitation_id,user_id,operation,state,attempts,updated_at')
        .eq('state', 'processing').lt('updated_at', staleBefore);
      query = applyOutboxInvitationScope(query, scopedInvitationId);
      return query.order('id', { ascending: true }).limit(10);
    })(),
  ]);
  if (pendingResult.error || staleResult.error) return NextResponse.json({ error: 'Outbox tidak dapat dibaca.' }, { status: 503 });
  const rows = [...(pendingResult.data ?? []), ...(staleResult.data ?? [])];

  let completed = 0;
  let failed = 0;
  let retryScheduled = 0;
  let reclaimed = 0;
  let claimed = 0;
  for (const candidate of rows) {
    const { data: claimResult, error: claimError } = await admin.rpc('claim_editorial_auth_outbox', { p_id: candidate.id });
    if (claimError) return NextResponse.json({ error: 'Outbox tidak dapat menuntut kerja dengan selamat.' }, { status: 503 });
    if (!claimResult) continue;
    const claim = claimResult as {
      outcome?: string;
      reclaimed?: boolean;
      row?: EditorialOutboxRow & { state: string; updated_at: string; delivery_payload: unknown; delivery_started_at: string | null };
    };
    if (claim.outcome === 'failed_attempt_limit' || claim.outcome === 'failed_ambiguous_delivery') { failed += 1; continue; }
    if (claim.outcome !== 'claimed' || !claim.row || claim.row.state !== 'processing'
        || typeof claim.row.updated_at !== 'string') {
      return NextResponse.json({ error: 'Outbox memberikan tuntutan kerja yang tidak sah.' }, { status: 503 });
    }
    const row = claim.row;
    const leaseToken = row.updated_at;
    let emailDeliveryStarted = Boolean(row.delivery_started_at);
    claimed += 1;
    if (claim.reclaimed) reclaimed += 1;

    try {
      let invitation: EditorialInvitation | null = null;
      if (row.operation === 'send_invitation' && row.invitation_id) {
        const { data, error } = await admin.from('editorial_invitations')
          .select('id,email,target_role,status,expires_at').eq('id', row.invitation_id).maybeSingle();
        if (error) throw error;
        invitation = data as EditorialInvitation | null;
      }
      const auth = {
        generateInvitationLink: async (email: string, options: { redirectTo: string; data: { bbk_invitation_id: string } }) => {
          const params = { email, options };
          let generated = await admin.auth.admin.generateLink({ type: 'invite', ...params });
          if (generated.error) {
            // Recover a crash after Auth created the identity but before the token
            // URL was persisted, without scanning or exposing the Auth user table.
            const { data: matches, error: lookupError } = await admin.rpc('editorial_invitation_user_matches', {
              p_email: email, p_invitation_id: options.data.bbk_invitation_id,
            });
            if (lookupError) throw { code: 'auth_lookup_transient', retryable: true };
            if (matches !== true) throw safeAuthFailure(generated.error);
            generated = await admin.auth.admin.generateLink({ type: 'magiclink', ...params });
          }
          if (generated.error) throw safeAuthFailure(generated.error);
          const user = generated.data.user;
          const properties = generated.data.properties;
          const tokenHash = properties.hashed_token;
          const verificationType = properties.verification_type;
          if (user.email?.toLowerCase() !== email.toLowerCase()
              || user.user_metadata?.bbk_invitation_id !== options.data.bbk_invitation_id
              || typeof tokenHash !== 'string'
              || (verificationType !== 'invite' && verificationType !== 'magiclink')) {
            throw { code: 'auth_link_identity_mismatch', retryable: false };
          }
          // Send a server-verifiable OTP callback URL, not an Auth URL that
          // redirects session tokens into a browser fragment.
          const callback = new URL('/auth/callback', siteUrl);
          callback.searchParams.set('token_hash', tokenHash);
          callback.searchParams.set('type', verificationType);
          callback.searchParams.set('next', '/onboarding');
          return callback.toString();
        },
        setLoginBanned: async (userId: string, banned: boolean) => {
          const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: banned ? '876000h' : 'none' });
          if (error) throw safeAuthFailure(error);
        },
      };
      await performEditorialOutboxOperation(
        row,
        invitation,
        auth,
        emailSender,
        siteUrl.toString(),
        async (payload: InvitationDeliveryPayload) => {
          const { data, error } = await admin.from('editorial_auth_outbox').update({ delivery_payload: payload })
            .eq('id', row.id).eq('state', 'processing').eq('updated_at', leaseToken)
            .is('delivery_payload', null).select('id').maybeSingle();
          if (error) throw { code: 'outbox_payload_store_transient', retryable: true };
          return Boolean(data);
        },
        async () => {
          if (row.delivery_started_at) return true;
          const { data, error } = await admin.from('editorial_auth_outbox')
            .update({ delivery_started_at: new Date().toISOString() })
            .eq('id', row.id).eq('state', 'processing').eq('updated_at', leaseToken)
            .is('delivery_started_at', null).select('id').maybeSingle();
          if (error) throw { code: 'outbox_delivery_start_transient', retryable: true };
          emailDeliveryStarted = Boolean(data);
          return emailDeliveryStarted;
        },
      );
      const completedAt = new Date().toISOString();
      const { data: finished, error: finishError } = await admin.from('editorial_auth_outbox').update({
        state: 'completed', completed_at: completedAt, updated_at: completedAt,
        failure_code: null, next_attempt_at: null, delivery_payload: null, delivery_started_at: null,
      }).eq('id', row.id).eq('state', 'processing').eq('updated_at', leaseToken)
        .select('id').maybeSingle();
      if (finishError || !finished) throw { code: 'outbox_finalize_transient', retryable: true };
      completed += 1;
    } catch (error) {
      const failure = getOutboxFailure(error);
      const willRetry = failure.retryable && row.attempts < MAX_ATTEMPTS;
      const failedAt = new Date();
      const update = {
        state: willRetry ? 'pending' : 'failed',
        failure_code: !willRetry && emailDeliveryStarted && !isConfirmedProviderRejection(failure.code) ? 'delivery_ambiguous' : failure.code,
        next_attempt_at: willRetry ? new Date(failedAt.getTime() + retryDelayMs(row.attempts)).toISOString() : null,
        updated_at: failedAt.toISOString(),
        ...(willRetry ? {} : {
          delivery_payload: null,
          ...(isConfirmedProviderRejection(failure.code) ? { delivery_started_at: null } : {}),
        }),
      };
      const { data: transitioned, error: transitionError } = await admin.from('editorial_auth_outbox').update(update)
        .eq('id', row.id).eq('state', 'processing').eq('updated_at', leaseToken)
        .select('id').maybeSingle();
      if (!transitionError && transitioned) {
        if (willRetry) retryScheduled += 1;
        else failed += 1;
      }
    }
  }
  // A scoped invitation dispatch must not drain the unrelated complaint inbox.
  if (scopedInvitationId === null) {
    // Drain complaint notification work from the transactional database outbox.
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

  for (const candidate of [...(complaintPendingResult.data ?? []), ...(complaintStaleResult.data ?? [])]) {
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
      const failure = getOutboxFailure(error);
      const willRetry = failure.retryable && row.attempts < MAX_ATTEMPTS;
      const failedAt = new Date();
      const update = {
        state: willRetry ? 'pending' : 'failed',
        failure_code: !willRetry && emailDeliveryStarted && !isConfirmedProviderRejection(failure.code)
          ? 'delivery_ambiguous' : failure.code,
        next_attempt_at: willRetry
          ? new Date(failedAt.getTime() + retryDelayMs(row.attempts)).toISOString() : null,
        updated_at: failedAt.toISOString(),
        ...(willRetry ? {} : {
          ...(isConfirmedProviderRejection(failure.code) ? { delivery_started_at: null } : {}),
        }),
      };
      const { data: transitioned, error: transitionError } =
        await admin.from('editorial_complaint_notification_outbox').update(update)
          .eq('id', row.id).eq('state', 'processing').eq('updated_at', leaseToken)
          .select('id').maybeSingle();
      if (!transitionError && transitioned) {
        if (willRetry) retryScheduled += 1;
        else failed += 1;
      }
    }
  }

  }

  return NextResponse.json({
    claimed, reclaimed, completed, retryScheduled, failed,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
