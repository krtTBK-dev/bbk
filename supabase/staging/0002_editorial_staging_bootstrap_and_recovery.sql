-- Staging-only follow-up migration. Technical reasons are recorded in
-- supabase/staging/SETUP.md: first-admin bootstrap must not grant the role from
-- an anonymous/authenticated client, and the recovery runner cannot DELETE
-- editorial_media directly because the reviewed baseline revoked service_role
-- table privileges. This migration adds narrow service-role-only functions.
-- Apply only to bbk-staging (xoilwpfffnhzemvftwxs); never production.

BEGIN;

CREATE FUNCTION public.bootstrap_bbk_staging_chief_editor(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_email text;
  v_confirmed_at timestamptz;
  v_existing_user_id uuid;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Staging administrator bootstrap requires the service role' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Staging Auth user id is required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 5);
  SELECT pg_catalog.lower(pg_catalog.btrim(u.email)), u.email_confirmed_at
    INTO v_email, v_confirmed_at
    FROM auth.users AS u
   WHERE u.id = p_user_id
   FOR SHARE;
  IF NOT FOUND OR v_email IS DISTINCT FROM 'krtbukitkepayang@gmail.com' OR v_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Only the confirmed official Chief Editor identity can be bootstrapped in staging' USING ERRCODE = '42501';
  END IF;

  SELECT r.user_id INTO v_existing_user_id
    FROM public.editorial_roles AS r
   WHERE r.role = 'chief_editor'
   FOR UPDATE;
  IF FOUND THEN
    IF v_existing_user_id = p_user_id THEN
      RETURN pg_catalog.jsonb_build_object('role', 'chief_editor', 'alreadyProvisioned', true);
    END IF;
    RAISE EXCEPTION 'A different Chief Editor role is already provisioned; operator review is required' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.editorial_roles (user_id, role) VALUES (p_user_id, 'chief_editor');
  RETURN pg_catalog.jsonb_build_object('role', 'chief_editor', 'alreadyProvisioned', false);
END;
$function$;
ALTER FUNCTION public.bootstrap_bbk_staging_chief_editor(uuid) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.bootstrap_bbk_staging_chief_editor(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bootstrap_bbk_staging_chief_editor(uuid) TO service_role;

CREATE FUNCTION public.editorial_staging_recovery_probe()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Staging recovery runner role is required' USING ERRCODE = '42501';
  END IF;
  RETURN true;
END;
$function$;
ALTER FUNCTION public.editorial_staging_recovery_probe() OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.editorial_staging_recovery_probe()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.editorial_staging_recovery_probe() TO service_role;

CREATE FUNCTION public.cleanup_editorial_staging_test_media(p_run_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_deleted integer;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Staging recovery runner role is required' USING ERRCODE = '42501';
  END IF;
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
