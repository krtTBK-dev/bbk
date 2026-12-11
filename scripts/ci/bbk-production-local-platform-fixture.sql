-- LOCAL CI FIXTURE ONLY.
-- Reconstructs the exact production-owned RLS event-trigger function in a
-- disposable Supabase Local Stack. This file must never be run against remote.
DO $fixture_guard$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_event_trigger WHERE evtname = 'ensure_rls')
     OR pg_catalog.to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected pre-existing RLS event trigger/function in local fixture; refusing to overwrite';
  END IF;
END;
$fixture_guard$;

CREATE FUNCTION public.rls_auto_enable()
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

ALTER FUNCTION public.rls_auto_enable() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated, service_role;

CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  EXECUTE FUNCTION public.rls_auto_enable();

DO $fixture_assert$
DECLARE
  v_function pg_catalog.pg_proc%ROWTYPE;
  v_trigger pg_catalog.pg_event_trigger%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_function
  FROM pg_catalog.pg_proc
  WHERE oid = 'public.rls_auto_enable()'::regprocedure;

  SELECT * INTO STRICT v_trigger
  FROM pg_catalog.pg_event_trigger
  WHERE evtname = 'ensure_rls';

  IF v_function.proowner <> 'postgres'::regrole
     OR v_function.prosecdef IS NOT TRUE
     OR NOT ('search_path=pg_catalog' = ANY(COALESCE(v_function.proconfig, ARRAY[]::text[])))
     OR pg_catalog.md5(v_function.prosrc) <> '23eb07c247315e6487a266866af55de5'
     OR pg_catalog.has_function_privilege('anon', v_function.oid, 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', v_function.oid, 'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role', v_function.oid, 'EXECUTE')
     OR v_trigger.evtenabled <> 'O'
     OR v_trigger.evtevent <> 'ddl_command_end'
     OR v_trigger.evtowner <> 'postgres'::regrole
     OR v_trigger.evtfoid <> 'public.rls_auto_enable()'::regprocedure
     OR NOT (v_trigger.evttags @> ARRAY['CREATE TABLE','CREATE TABLE AS','SELECT INTO']::text[]) THEN
    RAISE EXCEPTION 'Local RLS fixture does not match the audited production function/trigger';
  END IF;
END;
$fixture_assert$;
