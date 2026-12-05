import { createSupabaseServerClient } from './server';

export async function getVerifiedEditor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || user.email?.trim().toLowerCase() !== 'krtbukitkepayang@gmail.com') return null;
  const { data: role, error: roleError } = await supabase
    .from('editorial_roles').select('role').eq('user_id', user.id).maybeSingle();
  if (roleError || !role || !['chief_editor', 'super_admin'].includes(role.role)) return null;
  return { supabase, user, role: role.role as 'chief_editor' | 'super_admin' };
}
