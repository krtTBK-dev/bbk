import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type BootstrapEnv = {
  BBK_INITIAL_CHIEF_BOOTSTRAP_SECRET?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

function isAuthorized(request: Request, expected: string) {
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!supplied) return false;
  const a = Buffer.from(expected); const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** One-time, operator-controlled bootstrap. It creates an invite; it never accepts a role or grants access directly. */
export async function POST(request: Request) {
  let env: BootstrapEnv;
  try {
    const context = await getCloudflareContext({ async: true });
    env = context.env as unknown as BootstrapEnv;
  } catch {
    return NextResponse.json({ error: 'Konfigurasi runtime Cloudflare tidak tersedia.' }, { status: 503 });
  }

  const bootstrapSecret = env.BBK_INITIAL_CHIEF_BOOTSTRAP_SECRET;
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!bootstrapSecret || !supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: 'Bootstrap editorial belum dikonfigurasi.' }, { status: 503 });
  }
  if (!isAuthorized(request, bootstrapSecret)) {
    return NextResponse.json({ error: 'Tidak dibenarkan.' }, { status: 401 });
  }

  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: 'JSON tidak sah.' }, { status: 400 }); }
  if (!input || typeof input !== 'object' || Array.isArray(input) || typeof (input as Record<string, unknown>).email !== 'string') {
    return NextResponse.json({ error: 'Alamat e-mel diperlukan.' }, { status: 400 });
  }
  const email = ((input as { email: string }).email).trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Alamat e-mel tidak sah.' }, { status: 400 });
  }

  try {
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
      },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { error } = await admin.rpc('bbk_invite_initial_chief', { p_email: email });
    if (error) {
      const status = error.code === '42501' ? 403 : error.code === '22023' ? 400 : error.code === '55000' || error.code === '23505' ? 409 : 503;
      return NextResponse.json({ error: status === 503 ? 'Bootstrap tidak disahkan oleh pangkalan data.' : error.message }, { status, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ queued: true }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Supabase Admin tidak tersedia.' }, { status: 503 });
  }
}
