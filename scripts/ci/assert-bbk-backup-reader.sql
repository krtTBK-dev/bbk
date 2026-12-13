-- Read-only dump principal assertions. Run as bbk_backup_reader with
-- This file opens its own read-only transaction; it does not rely on pooler startup GUC forwarding.
\set ON_ERROR_STOP on
BEGIN TRANSACTION READ ONLY;
DO $bbk_backup_reader_guard$
DECLARE
  r pg_catalog.pg_roles%ROWTYPE;
  schema_name text;
BEGIN
  SELECT * INTO STRICT r
  FROM pg_catalog.pg_roles
  WHERE rolname = current_user;

  IF current_user <> 'bbk_backup_reader'
     OR NOT r.rolcanlogin
     OR pg_catalog.current_setting('transaction_read_only') <> 'on'
     OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication
     OR NOT r.rolbypassrls OR r.rolinherit
     OR pg_catalog.has_database_privilege(current_user, current_database(), 'CREATE')
     OR pg_catalog.pg_has_role(current_user, 'postgres', 'MEMBER')
     OR pg_catalog.pg_has_role(current_user, 'service_role', 'MEMBER')
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid
     ) THEN
    RAISE EXCEPTION 'Backup role identity, BYPASSRLS or non-write attributes do not match';
  END IF;

  FOREACH schema_name IN ARRAY ARRAY['public','auth','storage','bbk_internal','bbk_public_projection'] LOOP
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n WHERE n.nspname=schema_name)
       AND pg_catalog.has_schema_privilege(current_user, schema_name, 'CREATE') THEN
      RAISE EXCEPTION 'Backup role can CREATE in schema %', schema_name;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_namespace n
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection')
      AND NOT pg_catalog.has_schema_privilege(current_user, n.oid, 'USAGE')
  ) THEN
    RAISE EXCEPTION 'Backup role is missing USAGE on an application schema';
  END IF;

  IF EXISTS (
       SELECT 1
       FROM pg_catalog.pg_namespace n
       WHERE n.nspname IN ('auth','storage')
         AND pg_catalog.has_schema_privilege(current_user, n.oid, 'USAGE')
     )
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.pg_class c
       JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
       WHERE (
         (n.nspname='auth' AND c.relname='users')
         OR (n.nspname='storage' AND c.relname IN ('buckets','objects'))
       )
         AND pg_catalog.has_table_privilege(current_user, c.oid, 'SELECT')
     ) THEN
    RAISE EXCEPTION 'Backup role must use the count-only inventory helper, not direct Auth/Storage access';
  END IF;

  IF NOT pg_catalog.to_regprocedure('bbk_internal.bbk_backup_platform_inventory()') IS NOT NULL
     OR NOT pg_catalog.has_function_privilege(current_user, 'bbk_internal.bbk_backup_platform_inventory()', 'EXECUTE')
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
    RAISE EXCEPTION 'Backup role lacks the approved non-exposed platform inventory function or its owner/search_path/ACL is unsafe';
  END IF;

  IF NOT pg_catalog.to_regprocedure('bbk_internal.bbk_backup_auth_identity_manifest()') IS NOT NULL
     OR NOT pg_catalog.has_function_privilege(current_user, 'bbk_internal.bbk_backup_auth_identity_manifest()', 'EXECUTE')
     OR pg_catalog.has_function_privilege('anon', 'bbk_internal.bbk_backup_auth_identity_manifest()', 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', 'bbk_internal.bbk_backup_auth_identity_manifest()', 'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role', 'bbk_internal.bbk_backup_auth_identity_manifest()', 'EXECUTE')
     OR NOT (
       SELECT p.prosecdef
              AND p.proowner = 'postgres'::regrole
              AND p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
       FROM pg_catalog.pg_proc p
       WHERE p.oid = 'bbk_internal.bbk_backup_auth_identity_manifest()'::regprocedure
     ) THEN
    RAISE EXCEPTION 'Backup role lacks the approved Auth identity manifest or its owner/search_path/ACL is unsafe';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection','auth','storage')
      AND c.relkind IN ('r','p','S','v','m','f')
      AND (
        c.relowner = r.oid
        OR (c.relkind = 'S' AND pg_catalog.has_sequence_privilege(current_user, c.oid, 'UPDATE'))
        OR (c.relkind <> 'S' AND (
          pg_catalog.has_table_privilege(current_user, c.oid, 'INSERT')
          OR pg_catalog.has_table_privilege(current_user, c.oid, 'UPDATE')
          OR pg_catalog.has_table_privilege(current_user, c.oid, 'DELETE')
          OR pg_catalog.has_table_privilege(current_user, c.oid, 'TRUNCATE')
          OR pg_catalog.has_table_privilege(current_user, c.oid, 'TRIGGER')
        ))
      )
  ) THEN
    RAISE EXCEPTION 'Backup role has a write privilege or owns a database object';
  END IF;

  IF NOT pg_catalog.to_regprocedure('bbk_internal.bbk_backup_storage_policy_ready()') IS NOT NULL
     OR NOT pg_catalog.has_function_privilege(current_user, 'bbk_internal.bbk_backup_storage_policy_ready()', 'EXECUTE')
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
    RAISE EXCEPTION 'Storage readiness probe is missing or its SECURITY DEFINER owner/search_path/ACL is unsafe';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection')
      AND p.prosecdef
      AND p.oid NOT IN (
        pg_catalog.to_regprocedure('bbk_internal.bbk_backup_platform_inventory()'),
        pg_catalog.to_regprocedure('bbk_internal.bbk_backup_storage_policy_ready()'),
        pg_catalog.to_regprocedure('bbk_internal.bbk_backup_auth_identity_manifest()')
      )
      AND pg_catalog.has_function_privilege(current_user, p.oid, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Backup role can execute a SECURITY DEFINER application function';
  END IF;
END;
$bbk_backup_reader_guard$;
ROLLBACK;
