import type { SupabaseClient, User } from '@supabase/supabase-js';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';

export type EditorialEditorRole = 'chief_editor' | 'assistant_chief_editor';
export type EditorialDestination = '/admin' | '/journalist' | '/onboarding';

const CHIEF_EDITOR_EMAIL = 'krtbukitkepayang@gmail.com';

/**
 * Resolve access against the schema selected for this deployment.
 * The hardened 0004 production baseline has a role-only table and is Chief-only;
 * the later staging schema adds status and the journalist/onboarding roles.
 */
export async function getEditorialDestination(
  supabase: SupabaseClient,
  user: User,
  advancedRbacEnabled = editorialRbacV2Enabled(),
): Promise<EditorialDestination | null> {
  if (!user.email_confirmed_at || !user.email) return null;

  if (!advancedRbacEnabled) {
    if (user.email.trim().toLowerCase() !== CHIEF_EDITOR_EMAIL) return null;
    const { data, error } = await supabase.from('editorial_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    return data?.role === 'chief_editor' ? '/admin' : null;
  }

  const { data, error } = await supabase.from('editorial_roles')
    .select('role,status')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;

  if ((data?.role === 'chief_editor' || data?.role === 'assistant_chief_editor') && data.status === 'active') return '/admin';
  if (data?.role === 'journalist' && (data.status === 'active' || data.status === 'pending_approval')) return '/journalist';
  if (!data && typeof user.user_metadata?.bbk_invitation_id === 'string') return '/onboarding';
  return null;
}

export async function getEditorialRole(
  supabase: SupabaseClient,
  user: User,
  advancedRbacEnabled = editorialRbacV2Enabled(),
): Promise<EditorialEditorRole | null> {
  if (!user.email_confirmed_at || !user.email) return null;

  if (!advancedRbacEnabled) {
    if (user.email.trim().toLowerCase() !== CHIEF_EDITOR_EMAIL) return null;
    const { data, error } = await supabase.from('editorial_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    return data?.role === 'chief_editor' ? 'chief_editor' : null;
  }

  const { data, error } = await supabase.from('editorial_roles')
    .select('role,status')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;
  return data?.status === 'active' && (data.role === 'chief_editor' || data.role === 'assistant_chief_editor')
    ? data.role
    : null;
}
