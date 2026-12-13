import { redirect } from 'next/navigation';
import { MfaFlow } from '@/components/auth/mfa-flow';
import { getAuthenticatedEditorialIdentity, getEditorialMfaState } from '@/lib/supabase/editor';
import { supabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Aktifkan Pengesahan Dua Faktor', robots: { index: false, follow: false, nocache: true } };

export default async function MfaSetupPage() {
  if (!supabaseConfigured()) redirect('/login?error=configuration');

  let identity;
  try { identity = await getAuthenticatedEditorialIdentity(); }
  catch { redirect('/login?error=unavailable'); }
  if (!identity) redirect('/login?error=unauthorized');

  const nextPath = identity.role === 'journalist' ? '/journalist' : '/admin';
  try {
    const state = await getEditorialMfaState(identity.supabase);
    if (state.hasVerifiedTotp) redirect(`/mfa/verify?next=${encodeURIComponent(nextPath)}`);
  } catch {
    redirect('/login?error=mfa-unavailable');
  }

  return <MfaFlow mode="enroll" nextPath={nextPath} />;
}
