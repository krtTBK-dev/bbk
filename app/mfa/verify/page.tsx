import { redirect } from 'next/navigation';
import { MfaFlow } from '@/components/auth/mfa-flow';
import { getAuthenticatedEditorialIdentity, getEditorialMfaState } from '@/lib/supabase/editor';
import { supabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sahkan Pengesahan Dua Faktor', robots: { index: false, follow: false, nocache: true } };

export default async function MfaVerifyPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!supabaseConfigured()) redirect('/login?error=configuration');

  let identity;
  try { identity = await getAuthenticatedEditorialIdentity(); }
  catch { redirect('/login?error=unavailable'); }
  if (!identity) redirect('/login?error=unauthorized');

  const nextPath = identity.role === 'journalist' ? '/journalist' : '/admin';
  const requestedNext = (await searchParams).next;
  const safeNext = requestedNext === '/journalist' && identity.role === 'journalist' ? '/journalist' : nextPath;
  try {
    const state = await getEditorialMfaState(identity.supabase);
    if (!state.hasVerifiedTotp) redirect(`/mfa/setup?next=${encodeURIComponent(safeNext)}`);
    if (state.currentLevel === 'aal2') redirect(safeNext);
  } catch {
    redirect('/login?error=mfa-unavailable');
  }

  return <MfaFlow mode="verify" nextPath={safeNext} />;
}
