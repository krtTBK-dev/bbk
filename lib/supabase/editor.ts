import { createSupabaseServerClient } from './server';

export async function getVerifiedEditor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !user.email_confirmed_at || user.email?.trim().toLowerCase() !== 'krtbukitkepayang@gmail.com') return null;
  const { data: role, error: roleError } = await supabase
    .from('editorial_roles').select('role').eq('user_id', user.id).maybeSingle();
  if (roleError || role?.role !== 'chief_editor') return null;
  return { supabase, user, role: 'chief_editor' as const };
}
