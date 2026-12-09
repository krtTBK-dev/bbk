'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { getEditorialDestination } from '@/lib/supabase/editor-access';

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
      const resolved = await getEditorialDestination(supabase, data.user);
      if (resolved) destination = resolved;
      else failure = 'unauthorized';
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
  if (password.length < 12 || password !== confirm) redirect('/reset-password?error=password');
  if (!supabaseConfigured()) redirect('/login?error=configuration');

  let failure: 'unauthorized' | 'update' | 'unavailable' | undefined;
  let destination = '/admin';
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user || !user.email_confirmed_at) failure = 'unauthorized';
    else {
      const resolved = await getEditorialDestination(supabase, user);
      if (resolved) destination = resolved;
      else failure = 'unauthorized';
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
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Always leave the protected page, even if the auth service is unavailable.
    }
  }
  redirect('/login?signedout=1');
}
