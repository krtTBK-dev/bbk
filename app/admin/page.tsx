import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdminShell } from '@/components/admin/admin-shell';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Newsroom', robots: { index: false, follow: false, nocache: true } };
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) redirect('/login?error=configuration');
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  if (user.email?.trim().toLowerCase() !== 'krtbukitkepayang@gmail.com') redirect('/login?error=unauthorized');
  const { data: role } = await supabase.from('editorial_roles').select('role').eq('user_id', user.id).maybeSingle();
  if (!role || !['super_admin', 'chief_editor'].includes(role.role)) redirect('/login?error=no-role');
  return <AdminShell />;
}
