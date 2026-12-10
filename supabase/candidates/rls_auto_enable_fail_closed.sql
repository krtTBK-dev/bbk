-- CTO REVIEW CANDIDATE ONLY. Never execute without explicit change approval.
-- Target: audited public.rls_auto_enable() and event trigger ensure_rls.
-- This transaction replaces the swallowed-error body with fail-closed behavior,
-- then removes direct EXECUTE from API roles while preserving the event trigger.

BEGIN;

DO $preflight$
DECLARE
  v_fn oid;
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Run only as postgres after approved change; current_user=%', current_user;
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_roles
      WHERE rolname IN ('anon', 'authenticated', 'service_role')) <> 3 THEN
    RAISE EXCEPTION 'Expected Supabase API roles are missing; stop';
  END IF;

  SELECT p.oid INTO STRICT v_fn
  FROM pg_catalog.pg_proc AS p
  JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable'
    AND p.prorettype = 'pg_catalog.event_trigger'::regtype;

  IF (SELECT count(*) FROM pg_catalog.pg_proc AS p
      JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable') <> 1 THEN
    RAISE EXCEPTION 'Unexpected overload count for public.rls_auto_enable(); stop';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_roles AS r ON r.oid = p.proowner
    WHERE p.oid = v_fn AND r.rolname = 'postgres' AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
      AND pg_catalog.md5(p.prosrc) = 'c44fb229ea8a6b0afd04a0a33261c16c'
  ) THEN
    RAISE EXCEPTION 'Function body/owner/security/search_path differs from audited state; stop';
  END IF;
  IF (SELECT pg_catalog.array_agg(a::text ORDER BY a::text)
      FROM pg_catalog.pg_proc AS p,
           LATERAL pg_catalog.unnest(p.proacl) AS acl(a)
      WHERE p.oid = v_fn)
     IS DISTINCT FROM ARRAY[
       '=X/postgres', 'anon=X/postgres', 'authenticated=X/postgres',
       'postgres=X/postgres', 'service_role=X/postgres'
     ]::text[] THEN
    RAISE EXCEPTION 'Function ACL differs from audited pre-remediation state; stop';
  END IF;

  IF (SELECT count(*) FROM pg_catalog.pg_event_trigger AS e
      WHERE e.evtfoid = v_fn) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_event_trigger AS e
       WHERE e.evtname = 'ensure_rls' AND e.evtfoid = v_fn
         AND e.evtowner = 'postgres'::regrole
         AND e.evtevent = 'ddl_command_end' AND e.evtenabled = 'O'
         AND pg_catalog.cardinality(e.evttags) = 3
         AND e.evttags @> ARRAY['CREATE TABLE','CREATE TABLE AS','SELECT INTO']::text[]
     ) THEN
    RAISE EXCEPTION 'Expected enabled ensure_rls dependency changed; stop';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  cmd record;
  v_relname name;
  v_rls_enabled boolean;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_catalog.pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table', 'partitioned table')
  LOOP
    IF cmd.schema_name = 'public' THEN
      -- STRICT and absence of a catch block are deliberate: if catalog identity
      -- cannot be established or ALTER/verification fails, abort the DDL.
      SELECT c.relname
        INTO STRICT v_relname
      FROM pg_catalog.pg_class AS c
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
      WHERE c.oid = cmd.objid
        AND n.nspname = 'public'
        AND c.relkind IN ('r', 'p');

      EXECUTE pg_catalog.format(
        'ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', 'public', v_relname
      );

      SELECT c.relrowsecurity
        INTO STRICT v_rls_enabled
      FROM pg_catalog.pg_class AS c
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
      WHERE c.oid = cmd.objid AND n.nspname = 'public';

      IF v_rls_enabled IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'RLS verification failed for public.%', v_relname;
      END IF;
    END IF;
  END LOOP;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.rls_auto_enable()
  FROM PUBLIC, anon, authenticated, service_role;

DO $verify$
DECLARE
  v_fn oid := 'public.rls_auto_enable()'::regprocedure;
BEGIN
  IF NOT pg_catalog.has_function_privilege('postgres', v_fn, 'EXECUTE')
     OR pg_catalog.has_function_privilege('anon', v_fn, 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', v_fn, 'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'Post-remediation effective EXECUTE ACL is unexpected; abort';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_event_trigger AS e
    WHERE e.evtname = 'ensure_rls' AND e.evtfoid = v_fn
      AND e.evtenabled = 'O'
  ) THEN
    RAISE EXCEPTION 'ensure_rls no longer points to the remediated function; abort';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_roles AS r ON r.oid = p.proowner
    WHERE p.oid = v_fn AND r.rolname = 'postgres' AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
  ) THEN
    RAISE EXCEPTION 'Function security metadata changed unexpectedly; abort';
  END IF;
END;
$verify$;

COMMIT;
