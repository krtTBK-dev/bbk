import { NextResponse } from 'next/server';
import { createEmailSender } from '@/lib/editorial/email-provider';
import { submitComplaintAndNotify, type ComplaintSubmission } from '@/lib/editorial/complaint-notification';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import { createEditorialComplaintStore } from '@/lib/supabase/editorial-complaints';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function field(value: unknown, max: number) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max && !CONTROL.test(value)
    ? value.trim() : null;
}

export async function POST(request: Request) {
  if (!editorialRbacV2Enabled()) return NextResponse.json({ error: 'Saluran aduan belum diaktifkan.' }, { status: 503 });
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  let input: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 8_000) return NextResponse.json({ error: 'Aduan melebihi had saiz.' }, { status: 413 });
    input = JSON.parse(text) as Record<string, unknown>;
  } catch { return NextResponse.json({ error: 'Borang tidak sah.' }, { status: 400 }); }
  if (!input || Array.isArray(input) || typeof input !== 'object') return NextResponse.json({ error: 'Borang tidak sah.' }, { status: 400 });
  // Honeypot submissions are silently discarded to avoid advertising the filter to bots.
  if (typeof input.website === 'string' && input.website.trim()) {
    return NextResponse.json({ accepted: true, notificationStatus: 'queued' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  }
  const submissionKey = typeof input.submissionKey === 'string' ? input.submissionKey : '';
  const name = field(input.name, 100);
  const contact = field(input.contact, 120);
  const subject = field(input.subject, 160);
  const message = field(input.message, 3000);
  if (!UUID.test(submissionKey) || !name || !contact || !subject || !message) {
    return NextResponse.json({ error: 'Sila semak nama, hubungan, perkara dan butiran aduan.' }, { status: 400 });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try { admin = createSupabaseAdminClient(); }
  catch { return NextResponse.json({ error: 'Aduan tidak dapat disimpan buat masa ini. Cuba lagi sebentar.' }, { status: 503 }); }

  const submission: ComplaintSubmission = { submissionKey, name, contact, subject, message };
  let result: Awaited<ReturnType<typeof submitComplaintAndNotify>>;
  try {
    result = await submitComplaintAndNotify(createEditorialComplaintStore(admin), submission, () => createEmailSender());
  } catch {
    // Database insert failure is the only condition that prevents acceptance.
    return NextResponse.json({ error: 'Aduan tidak dapat disimpan. Tiada dakwaan bahawa ia telah diterima.' }, { status: 503 });
  }
  return NextResponse.json({
    accepted: true,
    complaintId: result.id,
    notificationStatus: result.notificationStatus,
  }, { status: result.duplicate ? 200 : 201, headers: { 'Cache-Control': 'no-store' } });
}
