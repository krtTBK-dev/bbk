import type { Metadata } from 'next';
import { LoginPage } from '@/components/auth/login-page';
import { supabaseConfigured } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Log Masuk Newsroom', robots: { index: false, follow: false } };

export default async function LoginRoute({ searchParams }: { searchParams: Promise<{ error?: string; recovery?: string }> }) {
  const params = await searchParams;
  return <LoginPage error={params.error} recovery={params.recovery} backendReady={supabaseConfigured()} />;
}
