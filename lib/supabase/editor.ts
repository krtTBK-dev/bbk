import { createSupabaseServerClient } from './server';

export type EditorialEditorRole = 'chief_editor' | 'assistant_chief_editor';

/** Resolve editor authority from the current confirmed Auth identity and DB role/status. */
export async function getVerifiedEditor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !user.email_confirmed_at || !user.email) return null;
  const { data: role, error: roleError } = await supabase
    .from('editorial_roles')
    .select('role,status')
    .eq('user_id', user.id)
    .maybeSingle();
  if (roleError || role?.status !== 'active'
      || (role.role !== 'chief_editor' && role.role !== 'assistant_chief_editor')) return null;
  return { supabase, user, role: role.role as EditorialEditorRole };
}
