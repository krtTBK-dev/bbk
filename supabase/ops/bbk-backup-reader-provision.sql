-- BBK read-only logical-backup principal.
-- Run manually in Supabase SQL Editor as the database administrator only
-- after CTO/DBA approval. This script creates the role as NOLOGIN and stores
-- no password. Activate LOGIN and set its unique high-entropy password later
-- in an approved interactive psql session using \password; never put a
-- password in this SQL file, a query history, a shell argument, or GitHub.
--
-- This principal is intentionally BYPASSRLS so pg_dump cannot produce an
-- incomplete snapshot from RLS-filtered rows. It is NOT a superuser and has
-- no write, schema-create, role-create, replication, or role-membership rights.
-- Direct SELECT grants are limited to BBK application schemas. No direct
-- USAGE or SELECT is granted on Supabase-managed Auth/Storage schemas.
-- A narrowly scoped SECURITY DEFINER inventory function returns only exact
-- counts; Auth users, Storage buckets/objects and large objects must be empty.

DO $guard$
DECLARE
  v_role_record pg_catalog.pg_roles%ROWTYPE;
BEGIN
  IF pg_catalog.to_regrole('bbk_backup_reader') IS NOT NULL THEN
    RAISE EXCEPTION 'bbk_backup_reader already exists; inspect and reconcile it manually instead of rerunning this provisioning script';
  END IF;
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Run this script as the Supabase postgres database administrator';
  END IF;

  SELECT * INTO STRICT v_role_record
  FROM pg_catalog.pg_roles
  WHERE rolname = current_user;
  IF NOT v_role_record.rolcreaterole OR NOT v_role_record.rolbypassrls THEN
    RAISE EXCEPTION 'Current postgres role cannot create a BYPASSRLS login; stop without using a superuser escalation';
  END IF;

  IF NOT pg_catalog.has_table_privilege(current_user, 'auth.users', 'SELECT')
     OR NOT pg_catalog.has_table_privilege(current_user, 'storage.buckets', 'SELECT')
     OR NOT pg_catalog.has_table_privilege(current_user, 'storage.objects', 'SELECT') THEN
    RAISE EXCEPTION 'postgres cannot read one or more managed tables needed by the SECURITY DEFINER inventory function';
  END IF;
END;
$guard$;

-- Provision the operational schema and the sole platform inventory function
-- before any production baseline migration runs. It may share bbk_internal
-- with the later app migration; that migration must preserve this schema.
CREATE SCHEMA IF NOT EXISTS bbk_internal AUTHORIZATION postgres;
DO $inventory_schema_guard$
BEGIN
  IF (
    SELECT nspowner
    FROM pg_catalog.pg_namespace
    WHERE nspname='bbk_internal'
  ) <> 'postgres'::regrole THEN
    RAISE EXCEPTION 'bbk_internal is not owned by postgres; do not alter ownership automatically';
  END IF;
END;
$inventory_schema_guard$;

DO $inventory_function_collision_guard$
BEGIN
  IF NOT pg_catalog.has_function_privilege(r.oid, 'bbk_internal.bbk_backup_storage_policy_ready()', 'EXECUTE')
     OR pg_catalog.has_function_privilege('anon', 'bbk_internal.bbk_backup_storage_policy_ready()', 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', 'bbk_internal.bbk_backup_storage_policy_ready()', 'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role', 'bbk_internal.bbk_backup_storage_policy_ready()', 'EXECUTE')
     OR NOT (
       SELECT p.prosecdef
              AND p.proowner = 'postgres'::regrole
              AND p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
       FROM pg_catalog.pg_proc p
       WHERE p.oid = 'bbk_internal.bbk_backup_storage_policy_ready()'::regprocedure
     ) THEN
    RAISE EXCEPTION 'Storage readiness probe owner/search_path/SECURITY DEFINER/EXECUTE ACL is not restricted to backup reader';
  END IF;

  IF pg_catalog.to_regprocedure('bbk_internal.bbk_backup_platform_inventory()') IS NOT NULL THEN
    RAISE EXCEPTION 'bbk_internal.bbk_backup_platform_inventory() already exists; inspect and reconcile it manually instead of replacing it';
  END IF;
END;
$inventory_function_collision_guard$;

CREATE FUNCTION bbk_internal.bbk_backup_platform_inventory()
RETURNS TABLE (
  auth_user_count bigint,
  storage_bucket_count bigint,
  storage_object_count bigint,
  large_object_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT
    (SELECT pg_catalog.count(*) FROM auth.users),
    (SELECT pg_catalog.count(*) FROM storage.buckets),
    (SELECT pg_catalog.count(*) FROM storage.objects),
    (SELECT pg_catalog.count(*) FROM pg_catalog.pg_largeobject_metadata);
$function$;
ALTER FUNCTION bbk_internal.bbk_backup_platform_inventory() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_internal.bbk_backup_platform_inventory()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE ROLE bbk_backup_reader
  NOLOGIN
  NOINHERIT
  BYPASSRLS
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  CONNECTION LIMIT 2;

-- Boolean-only check of the full Storage policy manifest. The public
-- function is created by the later application baseline, so the dynamic call
-- returns false until that function and all five exact Dashboard policies exist.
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

GRANT CONNECT ON DATABASE postgres TO bbk_backup_reader;

-- Direct access is limited to the BBK application schemas. Do not request
-- USAGE/SELECT on Supabase-managed auth/storage schemas: postgres does not own
-- their ACLs. A narrowly scoped SECURITY DEFINER inventory function handles
-- the exact empty-state counts instead.
GRANT USAGE ON SCHEMA public TO bbk_backup_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO bbk_backup_reader;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO bbk_backup_reader;

-- If the principal is provisioned after the BBK baseline exists, grant it
-- access to the current private application schemas as well. If provisioned
-- before the baseline, the migration grants USAGE and global default ACLs
-- cover the tables created afterwards.
DO $private_backup_reader_access$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='bbk_internal') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA bbk_internal TO bbk_backup_reader';
    EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA bbk_internal TO bbk_backup_reader';
    EXECUTE 'GRANT SELECT ON ALL SEQUENCES IN SCHEMA bbk_internal TO bbk_backup_reader';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='bbk_public_projection') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA bbk_public_projection TO bbk_backup_reader';
    EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA bbk_public_projection TO bbk_backup_reader';
    EXECUTE 'GRANT SELECT ON ALL SEQUENCES IN SCHEMA bbk_public_projection TO bbk_backup_reader';
  END IF;
  EXECUTE 'GRANT USAGE ON SCHEMA bbk_internal TO bbk_backup_reader';
  EXECUTE 'GRANT EXECUTE ON FUNCTION bbk_internal.bbk_backup_platform_inventory() TO bbk_backup_reader';
  EXECUTE 'GRANT EXECUTE ON FUNCTION bbk_internal.bbk_backup_storage_policy_ready() TO bbk_backup_reader';
END;
$private_backup_reader_access$;

-- Future objects created by postgres in the public application schema
-- remain readable. Keep these defaults schema-scoped; do not grant automatic
-- visibility into future Supabase-managed Auth or Storage tables.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT ON TABLES TO bbk_backup_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT ON SEQUENCES TO bbk_backup_reader;
DO $private_backup_reader_default_access$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='bbk_internal') THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA bbk_internal GRANT SELECT ON TABLES TO bbk_backup_reader';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA bbk_internal GRANT SELECT ON SEQUENCES TO bbk_backup_reader';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='bbk_public_projection') THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA bbk_public_projection GRANT SELECT ON TABLES TO bbk_backup_reader';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA bbk_public_projection GRANT SELECT ON SEQUENCES TO bbk_backup_reader';
  END IF;
END;
$private_backup_reader_default_access$;

-- Defensive postflight: stop if any capability beyond the intended read-only
-- backup shape was accidentally inherited or granted.
DO $assert$
DECLARE
  r pg_catalog.pg_roles%ROWTYPE;
BEGIN
  SELECT * INTO STRICT r
  FROM pg_catalog.pg_roles
  WHERE rolname = 'bbk_backup_reader';

  IF r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole
     OR r.rolreplication OR NOT r.rolbypassrls OR r.rolinherit THEN
    RAISE EXCEPTION 'backup-reader must remain NOLOGIN NOINHERIT BYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION until separately activated';
  END IF;

  IF pg_catalog.pg_has_role(r.oid, 'postgres'::regrole, 'MEMBER')
     OR pg_catalog.pg_has_role(r.oid, 'service_role'::regrole, 'MEMBER')
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid) THEN
    RAISE EXCEPTION 'backup-reader unexpectedly has role membership';
  END IF;

  IF pg_catalog.has_database_privilege(r.oid, 'postgres', 'CREATE')
     OR pg_catalog.has_schema_privilege(r.oid, 'public', 'CREATE')
     OR pg_catalog.has_schema_privilege(r.oid, 'auth', 'CREATE')
     OR pg_catalog.has_schema_privilege(r.oid, 'storage', 'CREATE') THEN
    RAISE EXCEPTION 'backup-reader unexpectedly has database/schema CREATE';
  END IF;

  IF EXISTS (
       SELECT 1
       FROM pg_catalog.pg_namespace n
       WHERE n.nspname IN ('auth','storage')
         AND pg_catalog.has_schema_privilege(r.oid, n.oid, 'USAGE')
     )
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.pg_class c
       JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
       WHERE (
         (n.nspname='auth' AND c.relname='users')
         OR (n.nspname='storage' AND c.relname IN ('buckets','objects'))
       )
         AND pg_catalog.has_table_privilege(r.oid, c.oid, 'SELECT')
     ) THEN
    RAISE EXCEPTION 'backup-reader must use only the approved count-only helper, not direct Auth/Storage access';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection')
      AND p.prosecdef
      AND p.oid NOT IN (
        pg_catalog.to_regprocedure('bbk_internal.bbk_backup_platform_inventory()'),
        pg_catalog.to_regprocedure('bbk_internal.bbk_backup_storage_policy_ready()')
      )
      AND pg_catalog.has_function_privilege(r.oid, p.oid, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'backup-reader can execute an unapproved BBK SECURITY DEFINER function';
  END IF;

  IF pg_catalog.to_regprocedure('bbk_internal.bbk_backup_platform_inventory()') IS NOT NULL THEN
    IF NOT pg_catalog.has_function_privilege(r.oid, 'bbk_internal.bbk_backup_platform_inventory()', 'EXECUTE')
       OR pg_catalog.has_function_privilege('anon', 'bbk_internal.bbk_backup_platform_inventory()', 'EXECUTE')
       OR pg_catalog.has_function_privilege('authenticated', 'bbk_internal.bbk_backup_platform_inventory()', 'EXECUTE')
       OR pg_catalog.has_function_privilege('service_role', 'bbk_internal.bbk_backup_platform_inventory()', 'EXECUTE')
       OR NOT (
         SELECT p.prosecdef
                AND p.proowner = 'postgres'::regrole
                AND p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
         FROM pg_catalog.pg_proc p
         WHERE p.oid = 'bbk_internal.bbk_backup_platform_inventory()'::regprocedure
       ) THEN
      RAISE EXCEPTION 'platform inventory function owner/search_path/SECURITY DEFINER/EXECUTE ACL is not restricted to backup reader';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection','auth','storage')
      AND c.relkind IN ('r','p','S','v','m','f')
      AND (
        c.relowner = r.oid
        OR (
          c.relkind = 'S'
          AND pg_catalog.has_sequence_privilege(r.oid, c.oid, 'UPDATE')
        )
        OR (
          c.relkind <> 'S'
          AND (
            pg_catalog.has_table_privilege(r.oid, c.oid, 'INSERT')
            OR pg_catalog.has_table_privilege(r.oid, c.oid, 'UPDATE')
            OR pg_catalog.has_table_privilege(r.oid, c.oid, 'DELETE')
            OR pg_catalog.has_table_privilege(r.oid, c.oid, 'TRUNCATE')
            OR pg_catalog.has_table_privilege(r.oid, c.oid, 'TRIGGER')
          )
        )
      )
  ) THEN
    RAISE EXCEPTION 'backup-reader owns an object or has INSERT/UPDATE/DELETE/TRUNCATE/TRIGGER/sequence UPDATE';
  END IF;
END;
$assert$;
