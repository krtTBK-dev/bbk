-- RECONSTRUCTED SOURCE: not the byte-for-byte original historical migration.
-- Reconstructed from live staging pg_proc ACLs and the current RBAC migration.
-- This preserves the staging-only recovery/cleanup boundary. No function body
-- or user data is changed by this migration.

BEGIN;

REVOKE ALL PRIVILEGES ON FUNCTION
  public.cleanup_editorial_staging_acceptance_run(text,uuid,timestamptz)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION
  public.cleanup_editorial_staging_acceptance_run(text,uuid,timestamptz)
  TO service_role;

REVOKE ALL PRIVILEGES ON FUNCTION
  bbk_internal.cleanup_editorial_staging_acceptance_run(text,uuid,timestamptz)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION
  bbk_internal.cleanup_editorial_staging_acceptance_run(text,uuid,timestamptz)
  TO service_role;

REVOKE ALL PRIVILEGES ON FUNCTION public.cleanup_editorial_staging_test_media(text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_editorial_staging_test_media(text)
  TO service_role;

REVOKE ALL PRIVILEGES ON FUNCTION bbk_internal.cleanup_editorial_staging_test_media(text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bbk_internal.cleanup_editorial_staging_test_media(text)
  TO service_role;

COMMIT;
