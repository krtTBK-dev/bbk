import type { UserRole } from './types';

/** Client navigation labels only. Server routes and Supabase RLS enforce access. */
export const ROLE_MODULES: Record<UserRole, readonly string[]> = {
  'ketua-editor': ['overview', 'review', 'publications', 'media'],
  wartawan: [],
};

export function canAccessModule(role: UserRole, module: string): boolean {
  return ROLE_MODULES[role].includes(module);
}

export function canManageUsers(role: UserRole): boolean {
  return role === 'ketua-editor';
}
