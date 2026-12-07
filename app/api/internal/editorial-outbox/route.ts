import { timingSafeEqual } from 'node:crypto';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { NextResponse } from 'next/server';
import { performEditorialOutboxOperation, type EditorialInvitation, type EditorialOutboxRow } from '@/lib/editorial/auth-outbox-operation';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const LEASE_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function isAuthorized(request: Request) {
  const expected = process.env.BBK_EDITORIAL_OUTBOX_SECRET;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected); const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Server-only batch worker. It can only act on database-created outbox rows. */
export async function POST(request: Request) {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Ciri pasukan editorial tidak diaktifkan untuk schema ini.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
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
  return NextResponse.json({ claimed, reclaimed, completed, failed }, { headers: { 'Cache-Control': 'no-store' } });
}
