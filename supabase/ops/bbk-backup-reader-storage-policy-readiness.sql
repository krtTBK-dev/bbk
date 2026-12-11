-- Add the boolean-only Storage readiness probe to an already-provisioned
-- bbk_backup_reader installation. Run as the Supabase postgres administrator.
-- This does not grant direct USAGE/SELECT on storage.* and does not modify data.
DO $guard$
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Run as the Supabase postgres database administrator';
  END IF;
  IF pg_catalog.to_regrole('bbk_backup_reader') IS NULL THEN
    RAISE EXCEPTION 'bbk_backup_reader must be provisioned first';
  END IF;
  IF pg_catalog.to_regnamespace('bbk_internal') IS NULL THEN
    RAISE EXCEPTION 'bbk_internal schema must be provisioned first';
  END IF;
  IF pg_catalog.to_regprocedure('bbk_internal.bbk_backup_storage_policy_ready()') IS NOT NULL THEN
    RAISE EXCEPTION 'Storage readiness helper already exists; inspect and reconcile manually';
  END IF;
END;
$guard$;

CREATE FUNCTION bbk_internal.bbk_backup_storage_policy_ready()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_ready boolean;
BEGIN
  IF pg_catalog.to_regprocedure('public.bbk_storage_policy_ready()') IS NULL THEN
    RETURN false;
  END IF;
  EXECUTE 'SELECT public.bbk_storage_policy_ready()' INTO v_ready;
  RETURN COALESCE(v_ready, false);
END;
$function$;
ALTER FUNCTION bbk_internal.bbk_backup_storage_policy_ready() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_internal.bbk_backup_storage_policy_ready()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bbk_internal.bbk_backup_storage_policy_ready()
  TO bbk_backup_reader;

DO $postflight$
BEGIN
  IF pg_catalog.has_function_privilege('bbk_backup_reader','bbk_internal.bbk_backup_storage_policy_ready()','EXECUTE') IS DISTINCT FROM true
     OR pg_catalog.has_function_privilege('anon','bbk_internal.bbk_backup_storage_policy_ready()','EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated','bbk_internal.bbk_backup_storage_policy_ready()','EXECUTE')
     OR pg_catalog.has_function_privilege('service_role','bbk_internal.bbk_backup_storage_policy_ready()','EXECUTE')
     OR NOT (
       SELECT p.prosecdef
          AND p.proowner='postgres'::regrole
          AND p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
       FROM pg_catalog.pg_proc p
       WHERE p.oid='bbk_internal.bbk_backup_storage_policy_ready()'::regprocedure
     ) THEN
    RAISE EXCEPTION 'Storage policy readiness helper privileges or owner/search_path are unsafe';
  END IF;
END;
$postflight$;
