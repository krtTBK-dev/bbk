import { redirect } from 'next/navigation';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';
import { JournalistWorkspace } from '@/components/admin/journalist-workspace';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';

export const dynamic = 'force-dynamic';

export default async function JournalistPage() {
  if (!editorialRbacV2Enabled()) redirect('/login?error=unavailable');
  if (!supabaseConfigured()) redirect('/login?error=configuration');
  let state: { user: { email_confirmed_at?: string | null } | null; role: { role: string; status: string } | null; unavailable: boolean } = { user: null, role: null, unavailable: false };
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) state.unavailable = true;
    else if (user) {
      state.user = user;
      const { data: role, error: roleError } = await supabase.from('editorial_roles').select('role,status').eq('user_id', user.id).maybeSingle();
      if (roleError) state.unavailable = true;
      else state.role = role;
    }
  } catch { state.unavailable = true; }
  if (state.unavailable) redirect('/login?error=unavailable');
  if (!state.user || !state.user.email_confirmed_at) redirect('/login');
  if (state.role?.role !== 'journalist') redirect('/login?error=unauthorized');
  if (state.role.status === 'pending_approval') return <main className="journalist-workspace journalist-pending"><section className="admin-panel"><span className="eyebrow">BBK EDITORIAL</span><h1>Akaun menunggu kelulusan</h1><p>Profil anda telah diterima. Editor akan menyemak akaun sebelum akses artikel dibuka. Tiada artikel editorial boleh dibaca atau diubah ketika status ini.</p></section></main>;
  if (state.role.status !== 'active') redirect('/login?error=unauthorized');
  return <main className="journalist-workspace"><JournalistWorkspace /></main>;
}
