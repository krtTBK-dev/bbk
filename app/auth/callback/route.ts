import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get('code');
  const tokenHash = params.get('token_hash');
  const otpType = params.get('type');
  const nextPath = params.get('next');
  const next = nextPath === '/reset-password' || nextPath === '/onboarding' ? nextPath : '/admin';

  // Supabase invitation, magic-link, and recovery URLs use token_hash plus type.
  // Keep their destinations fixed; never trust an arbitrary next parameter.
  if (tokenHash) {
    if (otpType !== 'invite' && otpType !== 'magiclink' && otpType !== 'recovery') {
      return NextResponse.redirect(new URL('/login?error=invalid', request.url));
    }
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });
    if (error) return NextResponse.redirect(new URL('/login?error=invalid', request.url));

    const destination = otpType === 'recovery' ? '/reset-password' : '/onboarding';
    return NextResponse.redirect(new URL(destination, request.url));
  }

  // Preserve the existing PKCE code flow for standard auth callbacks.
  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, request.url));
  }

  return NextResponse.redirect(new URL('/login?error=invalid', request.url));
}
