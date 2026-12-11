/** Application-side labels only; identity and permissions are verified server-side. */
export type UserRole = 'ketua-editor' | 'wartawan';

export const ROLE_LABEL: Record<UserRole, string> = {
  'ketua-editor': 'Ketua Editor',
  wartawan: 'Wartawan',
};
