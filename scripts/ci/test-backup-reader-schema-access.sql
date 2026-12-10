-- Local-only end-to-end test of the pre-provisioned BBK backup reader
-- after the current production baseline creates the private schemas.
-- Every DDL/DML operation is enclosed in a transaction and rolled back.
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

SET ROLE bbk_backup_reader;

DO $backup_reader_access$
BEGIN
  IF NOT pg_catalog.has_schema_privilege(current_user,'public','USAGE')
     OR NOT pg_catalog.has_schema_privilege(current_user,'bbk_internal','USAGE')
     OR NOT pg_catalog.has_schema_privilege(current_user,'bbk_public_projection','USAGE') THEN
    RAISE EXCEPTION 'Backup reader lacks USAGE on one or more BBK application schemas';
  END IF;

  IF NOT pg_catalog.has_table_privilege(current_user,'public.backup_reader_public_probe','SELECT')
     OR NOT pg_catalog.has_table_privilege(current_user,'bbk_internal.backup_reader_private_probe','SELECT')
     OR NOT pg_catalog.has_table_privilege(current_user,'bbk_public_projection.backup_reader_projection_probe','SELECT') THEN
    RAISE EXCEPTION 'Backup reader lacks SELECT on a future application table';
  END IF;

  IF pg_catalog.has_table_privilege(current_user,'public.backup_reader_public_probe','INSERT')
     OR pg_catalog.has_table_privilege(current_user,'public.backup_reader_public_probe','UPDATE')
     OR pg_catalog.has_table_privilege(current_user,'public.backup_reader_public_probe','DELETE')
     OR pg_catalog.has_table_privilege(current_user,'bbk_internal.backup_reader_private_probe','INSERT')
     OR pg_catalog.has_table_privilege(current_user,'bbk_public_projection.backup_reader_projection_probe','INSERT') THEN
    RAISE EXCEPTION 'Backup reader has a write privilege on an application table';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection','auth','storage')
      AND p.prosecdef
      AND pg_catalog.has_function_privilege(current_user,p.oid,'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Backup reader can execute a SECURITY DEFINER function after baseline installation';
  END IF;
END;
$backup_reader_access$;

DO $backup_reader_rows$
DECLARE
  n integer;
BEGIN
  SELECT pg_catalog.count(*) INTO n FROM public.backup_reader_public_probe;
  IF n <> 1 THEN RAISE EXCEPTION 'BYPASSRLS reader did not see the public row'; END IF;

  SELECT pg_catalog.count(*) INTO n FROM bbk_internal.backup_reader_private_probe;
  IF n <> 1 THEN RAISE EXCEPTION 'Reader did not see the private internal row'; END IF;

  SELECT pg_catalog.count(*) INTO n FROM bbk_public_projection.backup_reader_projection_probe;
  IF n <> 1 THEN RAISE EXCEPTION 'Reader did not see the public projection row'; END IF;
END;
$backup_reader_rows$;

RESET ROLE;
ROLLBACK;

\echo PASS: pre-existing backup reader can read future public/private tables, bypass RLS for dump completeness, and has no application writes or SECURITY DEFINER execution
