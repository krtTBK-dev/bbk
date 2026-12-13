-- Keep exposed PostgREST RPC wrappers SECURITY INVOKER.
-- Privileged implementation stays in non-exposed bbk_internal with fixed search_path
-- and explicit least-privilege EXECUTE grants.

CREATE OR REPLACE FUNCTION bbk_internal.bbk_editorial_install_ready_impl()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF NOT bbk_internal.is_bbk_chief_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.editorial_install_manifest
    WHERE id = 'bbk_editorial_production_baseline'
  );
END;
$function$;

ALTER FUNCTION bbk_internal.bbk_editorial_install_ready_impl() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_internal.bbk_editorial_install_ready_impl()
  FROM PUBLIC, anon, service_role;
GRANT USAGE ON SCHEMA bbk_internal TO authenticated;
GRANT EXECUTE ON FUNCTION bbk_internal.bbk_editorial_install_ready_impl()
  TO authenticated;

CREATE OR REPLACE FUNCTION public.bbk_editorial_install_ready()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'pg_catalog'
AS $function$
  SELECT bbk_internal.bbk_editorial_install_ready_impl();
$function$;

REVOKE ALL ON FUNCTION public.bbk_editorial_install_ready()
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.bbk_editorial_install_ready()
  TO authenticated;

CREATE OR REPLACE FUNCTION bbk_internal.bbk_update_assigned_assignment_impl(
  p_assignment_id text,
  p_status text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL OR NOT bbk_internal.is_bbk_journalist() THEN
    RAISE EXCEPTION 'Active journalist required' USING ERRCODE = '42501';
  END IF;
  IF p_assignment_id IS NULL OR pg_catalog.length(p_assignment_id) NOT BETWEEN 1 AND 120
     OR p_status IS NULL OR p_status NOT IN ('in_coverage','submitted') THEN
    RAISE EXCEPTION 'Invalid assignment update' USING ERRCODE = '22023';
  END IF;
  UPDATE public.editorial_assignments
     SET payload = pg_catalog.jsonb_set(payload, '{status}', pg_catalog.to_jsonb(p_status), true)
             || pg_catalog.jsonb_build_object('updatedAt', pg_catalog.clock_timestamp()),
         updated_at = pg_catalog.clock_timestamp()
   WHERE id = p_assignment_id AND assigned_to = v_user_id;
  RETURN FOUND;
END;
$function$;

ALTER FUNCTION bbk_internal.bbk_update_assigned_assignment_impl(text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_internal.bbk_update_assigned_assignment_impl(text,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION bbk_internal.bbk_update_assigned_assignment_impl(text,text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.bbk_update_assigned_assignment(
  p_assignment_id text,
  p_status text
)
RETURNS boolean
LANGUAGE sql
SECURITY INVOKER
SET search_path TO 'pg_catalog'
AS $function$
  SELECT bbk_internal.bbk_update_assigned_assignment_impl(p_assignment_id, p_status);
$function$;

REVOKE ALL ON FUNCTION public.bbk_update_assigned_assignment(text,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.bbk_update_assigned_assignment(text,text)
  TO authenticated;

DO $bbk_security_wrapper_postflight$
DECLARE
  is_definer boolean;
  has_fixed_path boolean;
BEGIN
  SELECT p.prosecdef, p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
    INTO STRICT is_definer, has_fixed_path
  FROM pg_catalog.pg_proc p
  WHERE p.oid='public.bbk_editorial_install_ready()'::regprocedure;
  IF is_definer OR NOT has_fixed_path THEN
    RAISE EXCEPTION 'bbk_editorial_install_ready public wrapper must be SECURITY INVOKER with fixed search_path';
  END IF;
  SELECT p.prosecdef, p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
    INTO STRICT is_definer, has_fixed_path
  FROM pg_catalog.pg_proc p
  WHERE p.oid='public.bbk_update_assigned_assignment(text,text)'::regprocedure;
  IF is_definer OR NOT has_fixed_path THEN
    RAISE EXCEPTION 'bbk_update_assigned_assignment public wrapper must be SECURITY INVOKER with fixed search_path';
  END IF;
  IF NOT has_function_privilege('authenticated','bbk_internal.bbk_editorial_install_ready_impl()','EXECUTE')
     OR NOT has_function_privilege('authenticated','bbk_internal.bbk_update_assigned_assignment_impl(text,text)','EXECUTE')
     OR has_function_privilege('anon','bbk_internal.bbk_editorial_install_ready_impl()','EXECUTE')
     OR has_function_privilege('anon','bbk_internal.bbk_update_assigned_assignment_impl(text,text)','EXECUTE')
     OR has_function_privilege('service_role','bbk_internal.bbk_editorial_install_ready_impl()','EXECUTE')
     OR has_function_privilege('service_role','bbk_internal.bbk_update_assigned_assignment_impl(text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Private SECURITY DEFINER helper ACL does not match the authenticated-only contract';
  END IF;
END;
$bbk_security_wrapper_postflight$;
