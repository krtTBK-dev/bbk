import { createSupabaseServerClient } from './server';
import { getEditorialRole } from './editor-access';

export type EditorialEditorRole = 'chief_editor' | 'assistant_chief_editor';

/** Resolve editor authority using only the schema enabled by this deployment. */
export async function getVerifiedEditor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !user.email_confirmed_at || !user.email) return null;
  try {
    const role = await getEditorialRole(supabase, user);
    return role ? { supabase, user, role } : null;
  } catch {
    return null;
  }
}
