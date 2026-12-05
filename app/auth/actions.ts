'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function signInAction(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (email !== 'krtbukitkepayang@gmail.com' || !password) redirect('/login?error=unauthorized');
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect('/login?error=invalid');
  redirect('/admin');
}

export async function requestPasswordRecovery(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (email !== 'krtbukitkepayang@gmail.com') redirect('/login?recovery=sent');
  const supabase = await createSupabaseServerClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) redirect('/login?error=configuration');
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl.replace(/\/$/, '')}/auth/callback?next=/reset-password` });
  // Keep account enumeration private: show the same response if mail delivery is unavailable.
  redirect('/login?recovery=sent');
}

export async function updatePasswordAction(formData: FormData) {
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (password.length < 12 || password !== confirm) redirect('/reset-password?error=password');
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email?.toLowerCase() !== 'krtbukitkepayang@gmail.com') redirect('/login?error=unauthorized');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect('/reset-password?error=update');
  redirect('/admin');
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login?signedout=1');
}
