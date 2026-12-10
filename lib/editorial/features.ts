/** Optional second-phase editorial RBAC remains disabled unless its matching SQL is installed. */
export function editorialRbacV2Enabled(value: string | undefined = process.env.BBK_EDITORIAL_RBAC_V2) {
  return value === 'true';
}
