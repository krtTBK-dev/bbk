import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdminShell } from '@/components/admin/admin-shell';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Newsroom', robots: { index: false, follow: false, nocache: true } };
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) redirect('/login?error=configuration');
  let accessError: 'login' | 'unauthorized' | 'no-role' | 'unavailable' = 'unavailable';
  let isChiefEditor = false;
  let initialProfile = { displayName: 'Ketua Editor', email: '', role: 'chief_editor' as const };
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) accessError = 'unavailable';
    else if (!user) accessError = 'login';
    else if (!user.email_confirmed_at || user.email?.trim().toLowerCase() !== 'krtbukitkepayang@gmail.com') accessError = 'unauthorized';
    else {
      const { data: role, error: roleError } = await supabase.from('editorial_roles').select('role').eq('user_id', user.id).maybeSingle();
      if (roleError) accessError = 'unavailable';
      else if (role?.role === 'chief_editor') {
        isChiefEditor = true;
        const metadataName = user.user_metadata?.display_name;
        const fullName = user.user_metadata?.full_name;
        initialProfile = {
          displayName: typeof metadataName === 'string' && metadataName.trim()
            ? metadataName.trim()
            : typeof fullName === 'string' && fullName.trim() ? fullName.trim() : 'Ketua Editor',
          email: user.email ?? '',
          role: 'chief_editor',
        };
      } else accessError = 'no-role';
    }
  } catch {
    accessError = 'unavailable';
  }
  if (isChiefEditor) return <AdminShell initialProfile={initialProfile} />;
  redirect(accessError === 'login' ? '/login' : `/login?error=${accessError}`);
}
