'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { isPwnedPassword } from '@/lib/security/pwned-password';

export async function signInAction(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) redirect('/login?error=invalid');
  if (!supabaseConfigured()) redirect('/login?error=configuration');

  let failure: 'invalid' | 'unavailable' | 'unauthorized' | undefined;
  let destination = '/admin';
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) failure = error.status === 400 || error.status === 401 ? 'invalid' : 'unavailable';
    else if (data.user) {
      const { data: role, error: roleError } = await supabase.from('editorial_roles').select('role,status').eq('user_id', data.user.id).maybeSingle();
      if (roleError) failure = 'unavailable';
      else if (role?.role === 'journalist' && ['active', 'pending_approval'].includes(role.status)) destination = '/journalist';
      else if (['chief_editor', 'assistant_chief_editor'].includes(role?.role ?? '') && role?.status === 'active') destination = '/admin';
      else if (!role && typeof data.user.user_metadata?.bbk_invitation_id === 'string') destination = '/onboarding';
      else failure = 'unauthorized';

      if (!failure && destination !== '/onboarding') {
        const { data: factors, error: factorError } = await supabase.auth.mfa.listFactors();
        if (factorError) failure = 'unavailable';
        else {
          const hasVerifiedTotp = (factors?.totp ?? []).some((factor) => factor.status === 'verified');
          destination = `/mfa/${hasVerifiedTotp ? 'verify' : 'setup'}?next=${encodeURIComponent(destination)}`;
        }
      }
    } else failure = 'unavailable';
  } catch {
    failure = 'unavailable';
  }
  if (failure) redirect(`/login?error=${failure}`);
  redirect(destination);
}

export async function requestPasswordRecovery(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!email) redirect('/login?recovery=sent');
  if (!supabaseConfigured()) redirect('/login?error=configuration');
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) redirect('/login?error=configuration');

  let unavailable = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl.replace(/\/$/, '')}/auth/callback?next=/reset-password` });
    unavailable = Boolean(error);
  } catch {
    unavailable = true;
  }
  if (unavailable) redirect('/login?error=unavailable');
  // Keep account enumeration private: show the same response if no email is registered.
  redirect('/login?recovery=sent');
}

export async function updatePasswordAction(formData: FormData) {
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (password.length < 16 || password !== confirm) redirect('/reset-password?error=password');
  if (!supabaseConfigured()) redirect('/login?error=configuration');

  let failure: 'unauthorized' | 'update' | 'unavailable' | 'compromised' | 'security-check' | undefined;
  let destination = '/admin';
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user || !user.email_confirmed_at) failure = 'unauthorized';
    else {
      const { data: role, error: roleError } = await supabase.from('editorial_roles').select('role,status').eq('user_id', user.id).maybeSingle();
      if (roleError) failure = 'unavailable';
      else if (role?.role === 'journalist' && ['active', 'pending_approval'].includes(role.status)) destination = '/journalist';
      else if (['chief_editor', 'assistant_chief_editor'].includes(role?.role ?? '') && role?.status === 'active') destination = '/admin';
      else if (!role && typeof user.user_metadata?.bbk_invitation_id === 'string') destination = '/onboarding';
      else failure = 'unauthorized';
      if (!failure) {
        let compromised: boolean;
        try { compromised = await isPwnedPassword(password); }
        catch { failure = 'security-check'; compromised = false; }
        if (compromised) failure = 'compromised';
      }
      if (!failure) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) failure = 'update';
      }
    }
  } catch {
    failure = 'unavailable';
  }
  if (failure === 'unauthorized') redirect('/login?error=unauthorized');
  if (failure) redirect(`/reset-password?error=${failure}`);
  redirect(destination);
}

export async function signOutAction() {
  if (supabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut();
    } catch {
      // Always leave the protected page, even if the auth service is unavailable.
    }
  }
  redirect('/login?signedout=1');
}
