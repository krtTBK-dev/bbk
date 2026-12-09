import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TEST_CHIEF_EMAIL = 'bbk_chief_test@gmail.com';
const noStore = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };

function isAuthorized(request: Request) {
  const expected = process.env.BBK_INITIAL_CHIEF_BOOTSTRAP_SECRET;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Staging-only repair for one known acceptance fixture whose onboarding audit
 * and accepted invitation remain intact but whose role row was accidentally
 * removed. It cannot create users, accept invitations, or target production.
 */
export async function POST(request: Request) {
  if (process.env.BBK_DEPLOYMENT_ENVIRONMENT !== 'staging'
      || process.env.BBK_WORKER_TARGET_NAME !== 'bbk-editorial-staging'
      || process.env.BBK_EDITORIAL_RBAC_V2 !== 'true') {
    return NextResponse.json({ error: 'Not found.' }, { status: 404, headers: noStore });
  }
  if (!process.env.BBK_INITIAL_CHIEF_BOOTSTRAP_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Staging recovery is not configured.' }, { status: 503, headers: noStore });
  }
  if (!isAuthorized(request)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });

  let input: unknown;
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400, headers: noStore }); }
  if (!input || typeof input !== 'object' || Array.isArray(input)
      || (input as Record<string, unknown>).email !== TEST_CHIEF_EMAIL) {
    return NextResponse.json({ error: 'Only the dedicated staging Chief fixture can be repaired.' }, { status: 400, headers: noStore });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc('bbk_restore_staging_orphaned_chief_fixture', {
      p_email: TEST_CHIEF_EMAIL,
    });
    if (error || data?.restored !== true) {
      return NextResponse.json({ error: 'The database rejected the staging fixture repair.' }, { status: 409, headers: noStore });
    }
    return NextResponse.json({ restored: true, role: data.role, status: data.status }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: 'Staging fixture repair is unavailable.' }, { status: 503, headers: noStore });
  }
}
