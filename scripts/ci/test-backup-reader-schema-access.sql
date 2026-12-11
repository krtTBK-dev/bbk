-- Local-only test of backup-reader ACLs after the production baseline creates
-- its application schemas. This file is run by the local postgres owner; it
-- inspects the target role's actual ACLs without granting it role membership.
-- All probe DDL/data is rolled back.
\set ON_ERROR_STOP on
BEGIN;

CREATE TABLE public.backup_reader_public_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO public.backup_reader_public_probe VALUES (1,'public-row');

CREATE TABLE bbk_internal.backup_reader_private_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO bbk_internal.backup_reader_private_probe VALUES (1,'private-row');

CREATE TABLE bbk_public_projection.backup_reader_projection_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO bbk_public_projection.backup_reader_projection_probe VALUES (1,'projection-row');

DO $backup_reader_access$
BEGIN
  IF NOT pg_catalog.has_schema_privilege('bbk_backup_reader','public','USAGE')
     OR NOT pg_catalog.has_schema_privilege('bbk_backup_reader','bbk_internal','USAGE')
     OR NOT pg_catalog.has_schema_privilege('bbk_backup_reader','bbk_public_projection','USAGE') THEN
    RAISE EXCEPTION 'Backup reader lacks USAGE on one or more BBK application schemas';
  END IF;

  IF NOT pg_catalog.has_table_privilege('bbk_backup_reader','public.backup_reader_public_probe','SELECT')
     OR NOT pg_catalog.has_table_privilege('bbk_backup_reader','bbk_internal.backup_reader_private_probe','SELECT')
     OR NOT pg_catalog.has_table_privilege('bbk_backup_reader','bbk_public_projection.backup_reader_projection_probe','SELECT') THEN
    RAISE EXCEPTION 'Backup reader lacks SELECT on a future application table';
  END IF;

  IF pg_catalog.has_table_privilege('bbk_backup_reader','public.backup_reader_public_probe','INSERT')
     OR pg_catalog.has_table_privilege('bbk_backup_reader','public.backup_reader_public_probe','UPDATE')
     OR pg_catalog.has_table_privilege('bbk_backup_reader','public.backup_reader_public_probe','DELETE')
     OR pg_catalog.has_table_privilege('bbk_backup_reader','bbk_internal.backup_reader_private_probe','INSERT')
     OR pg_catalog.has_table_privilege('bbk_backup_reader','bbk_public_projection.backup_reader_projection_probe','INSERT') THEN
    RAISE EXCEPTION 'Backup reader has a write privilege on an application table';
  END IF;

  IF NOT pg_catalog.has_function_privilege('bbk_backup_reader','bbk_internal.bbk_backup_platform_inventory()','EXECUTE')
     OR pg_catalog.has_function_privilege('anon','bbk_internal.bbk_backup_platform_inventory()','EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated','bbk_internal.bbk_backup_platform_inventory()','EXECUTE')
     OR pg_catalog.has_function_privilege('service_role','bbk_internal.bbk_backup_platform_inventory()','EXECUTE') THEN
    RAISE EXCEPTION 'Approved platform inventory function EXECUTE ACL is not backup-reader-only';
  END IF;

  IF NOT pg_catalog.has_function_privilege('bbk_backup_reader','bbk_internal.bbk_backup_storage_policy_ready()','EXECUTE')
     OR pg_catalog.has_function_privilege('anon','bbk_internal.bbk_backup_storage_policy_ready()','EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated','bbk_internal.bbk_backup_storage_policy_ready()','EXECUTE')
     OR pg_catalog.has_function_privilege('service_role','bbk_internal.bbk_backup_storage_policy_ready()','EXECUTE') THEN
    RAISE EXCEPTION 'Storage readiness probe EXECUTE ACL is not backup-reader-only';
  END IF;

  IF bbk_internal.bbk_backup_storage_policy_ready() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'The exact reviewed five-policy Storage set must be ready before backup';
  END IF;

  -- Permissive policies are ORed. A sixth broad policy must fail closed.
  EXECUTE 'CREATE POLICY bbk_backup_reader_unsafe_policy_probe ON storage.objects FOR SELECT TO authenticated USING (true)';
  IF bbk_internal.bbk_backup_storage_policy_ready() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Storage readiness probe accepted an extra permissive policy';
  END IF;
  EXECUTE 'DROP POLICY bbk_backup_reader_unsafe_policy_probe ON storage.objects';
  IF bbk_internal.bbk_backup_storage_policy_ready() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Storage readiness probe did not recover after the extra policy was removed';
  END IF;

  IF EXISTS (
       SELECT 1
       FROM pg_catalog.pg_namespace n
       WHERE n.nspname IN ('auth','storage')
         AND pg_catalog.has_schema_privilege('bbk_backup_reader', n.oid, 'USAGE')
     )
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.pg_class c
       JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
       WHERE (
         (n.nspname='auth' AND c.relname='users')
         OR (n.nspname='storage' AND c.relname IN ('buckets','objects'))
       )
         AND pg_catalog.has_table_privilege('bbk_backup_reader', c.oid, 'SELECT')
     ) THEN
    RAISE EXCEPTION 'Backup reader has direct Auth/Storage access outside its narrow count-only helper';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection')
      AND p.prosecdef
      AND p.oid NOT IN (
        pg_catalog.to_regprocedure('bbk_internal.bbk_backup_platform_inventory()'),
        pg_catalog.to_regprocedure('bbk_internal.bbk_backup_storage_policy_ready()')
      )
      AND pg_catalog.has_function_privilege('bbk_backup_reader',p.oid,'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Backup reader can execute an unapproved BBK SECURITY DEFINER function after baseline installation';
  END IF;
END;
$backup_reader_access$;

ROLLBACK;

\echo PASS: backup reader helper ACLs are restricted; readiness rejects extra permissive Storage policies
