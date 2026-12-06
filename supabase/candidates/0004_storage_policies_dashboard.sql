-- Companion policy installer for 0004_editorial_baseline_hardened.sql.
-- Run only AFTER 0004 committed, using the Supabase Dashboard SQL editor /
-- policy provisioning context that is permitted to create policies on
-- storage.objects (owned by supabase_storage_admin).
--
-- No GRANT/REVOKE, SET ROLE, ownership changes, or table writes are attempted.
-- If the Dashboard SQL context is not allowed to create policies, this script
-- fails and rolls back; stop and use the Supabase-managed Storage Policies UI.
-- Never work around an ownership error.

BEGIN;

DO $storage_policy_preflight$
BEGIN
  IF pg_catalog.to_regclass('storage.objects') IS NULL
     OR pg_catalog.to_regclass('storage.buckets') IS NULL
     OR pg_catalog.to_regprocedure('public.is_bbk_chief_editor()') IS NULL THEN
    RAISE EXCEPTION 'Run the approved 0004 baseline first; Storage table/helper is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_class
     WHERE oid = 'storage.objects'::regclass AND relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'Storage RLS is not enabled; refusing to create access policies';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
     WHERE id = 'newsroom-media' AND name = 'newsroom-media'
       AND public IS TRUE AND file_size_limit = 10485760
       AND allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[]
  ) THEN
    RAISE EXCEPTION 'Expected public newsroom-media bucket is missing or has drifted';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
     WHERE polrelid = 'storage.objects'::regclass
  ) THEN
    RAISE EXCEPTION 'storage.objects already has policies; inspect them rather than combining permissive policies';
  END IF;

  IF NOT pg_catalog.has_table_privilege('anon', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'INSERT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'UPDATE')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'DELETE')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'INSERT')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'UPDATE')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'DELETE') THEN
    RAISE EXCEPTION 'Required Supabase Storage API grants are absent; do not rewrite platform ACLs';
  END IF;
END;
$storage_policy_preflight$;

CREATE POLICY newsroom_media_public_read
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'newsroom-media');

CREATE POLICY newsroom_media_chief_editor_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'newsroom-media' AND public.is_bbk_chief_editor());

CREATE POLICY newsroom_media_chief_editor_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'newsroom-media' AND public.is_bbk_chief_editor())
  WITH CHECK (bucket_id = 'newsroom-media' AND public.is_bbk_chief_editor());

CREATE POLICY newsroom_media_chief_editor_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'newsroom-media' AND public.is_bbk_chief_editor());

DO $storage_policy_verify$
DECLARE
  v_policy_count integer;
BEGIN
  SELECT count(*)::integer INTO v_policy_count
    FROM pg_catalog.pg_policy
   WHERE polrelid = 'storage.objects'::regclass;
  IF v_policy_count <> 4 THEN
    RAISE EXCEPTION 'Expected exactly four BBK Storage policies; found %', v_policy_count;
  END IF;

  IF EXISTS (
    WITH expected(policyname, cmd, roles, using_expr, check_expr) AS (
      VALUES
        ('newsroom_media_public_read'::text, 'SELECT'::text,
         ARRAY['anon','authenticated']::text[], 'bucket_id=''newsroom-media''::text'::text, ''::text),
        ('newsroom_media_chief_editor_insert'::text, 'INSERT'::text,
         ARRAY['authenticated']::text[], ''::text,
         'bucket_id=''newsroom-media''::textandis_bbk_chief_editor'::text),
        ('newsroom_media_chief_editor_update'::text, 'UPDATE'::text,
         ARRAY['authenticated']::text[],
         'bucket_id=''newsroom-media''::textandis_bbk_chief_editor'::text,
         'bucket_id=''newsroom-media''::textandis_bbk_chief_editor'::text),
        ('newsroom_media_chief_editor_delete'::text, 'DELETE'::text,
         ARRAY['authenticated']::text[],
         'bucket_id=''newsroom-media''::textandis_bbk_chief_editor'::text, ''::text)
    ), actual AS (
      SELECT p.polname::text AS policyname,
             CASE p.polcmd WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT'
                           WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE'
                           ELSE 'ALL' END AS cmd,
             ARRAY(SELECT role_name.rolname::text
                     FROM pg_catalog.unnest(p.polroles) AS policy_role(role_oid)
                     JOIN pg_catalog.pg_roles AS role_name ON role_name.oid = policy_role.role_oid
                    ORDER BY role_name.rolname) AS roles,
             pg_catalog.lower(pg_catalog.regexp_replace(
               pg_catalog.replace(COALESCE(pg_catalog.pg_get_expr(p.polqual, p.polrelid), ''), 'public.', ''),
               '[[:space:]()]', '', 'g')) AS using_expr,
             pg_catalog.lower(pg_catalog.regexp_replace(
               pg_catalog.replace(COALESCE(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), ''), 'public.', ''),
               '[[:space:]()]', '', 'g')) AS check_expr
        FROM pg_catalog.pg_policy AS p
       WHERE p.polrelid = 'storage.objects'::regclass
    )
    SELECT 1
      FROM expected AS e
      FULL OUTER JOIN actual AS a USING (policyname)
     WHERE e.policyname IS NULL OR a.policyname IS NULL
        OR e.cmd IS DISTINCT FROM a.cmd
        OR e.roles IS DISTINCT FROM a.roles
        OR e.using_expr IS DISTINCT FROM a.using_expr
        OR e.check_expr IS DISTINCT FROM a.check_expr
  ) THEN
    RAISE EXCEPTION 'Storage policy definition or role grant differs from reviewed BBK policy set';
  END IF;

END;
$storage_policy_verify$;

COMMIT;
