-- Supabase sb_secret API keys do not provide a JWT role claim. Rely on the
-- narrowly scoped PostgreSQL EXECUTE ACL for this service-only staging cleanup.
BEGIN;

CREATE OR REPLACE FUNCTION public.cleanup_editorial_staging_test_media(p_run_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_deleted integer;
BEGIN
  IF p_run_id IS NULL OR p_run_id !~ '^bbk-e2e-[a-f0-9]{12}$' THEN
    RAISE EXCEPTION 'Staging E2E run id is invalid' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.editorial_media AS m
   WHERE m.payload->>'name' LIKE ('BBK E2E Media ' || p_run_id || '%');
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN pg_catalog.jsonb_build_object('deletedRows', v_deleted);
END;
$function$;
ALTER FUNCTION public.cleanup_editorial_staging_test_media(text) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.cleanup_editorial_staging_test_media(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_editorial_staging_test_media(text) TO service_role;

COMMIT;
