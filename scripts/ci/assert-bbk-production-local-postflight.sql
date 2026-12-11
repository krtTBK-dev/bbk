-- Native Supabase Local Stack postflight for the current production baseline.
-- This assertion file is local CI only; it performs no writes.
\set ON_ERROR_STOP on

DO $bbk_native_postflight$
DECLARE
  expected_tables text[] := ARRAY[
    'editorial_roles','editorial_categories','editorial_articles','editorial_media',
    'editorial_reviews','editorial_site_content','editorial_install_manifest',
    'editorial_role_audit','editorial_profiles','editorial_invitations',
    'editorial_journalist_slots','editorial_auth_outbox','editorial_homepage_layout',
    'editorial_complaints','editorial_complaint_communications'
  ];
  expected_views text[] := ARRAY[
    'public_editorial_categories','public_site_content','public_editorial_articles'
  ];
  expected_public_policies text[] := ARRAY[
    'editorial_roles_self_or_editor_read',
    'editorial_articles_editor_or_owner_read',
    'editorial_reviews_editor_or_owner_read',
    'editorial_media_editor_only',
    'editorial_categories_editor_read',
    'editorial_site_content_editor_read',
    'editorial_profiles_self_or_editor_read',
    'editorial_invitations_editor_read',
    'editorial_role_audit_editor_read',
    'editorial_complaints_editor_read',
    'editorial_complaint_communications_editor_read'
  ];
  expected_storage_policies text[] := ARRAY[
    'bbk_newsroom_media_editor_select',
    'bbk_newsroom_media_editor_insert',
    'bbk_newsroom_media_editor_update',
    'bbk_newsroom_media_editor_delete',
    'bbk_newsroom_media_backup_list'
  ];
  v_count integer;
  v_name text;
  v_function oid;
  v_bucket record;
  v_rls_function pg_catalog.pg_proc%ROWTYPE;
BEGIN
  FOREACH v_name IN ARRAY expected_tables LOOP
    IF pg_catalog.to_regclass('public.' || v_name) IS NULL THEN
      RAISE EXCEPTION 'Missing production table public.%', v_name;
    END IF;
  END LOOP;

  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = ANY(expected_tables)
    AND c.relkind IN ('r','p');
  IF v_count <> pg_catalog.cardinality(expected_tables) THEN
    RAISE EXCEPTION 'Expected % production tables, found %', pg_catalog.cardinality(expected_tables), v_count;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r','p')
      AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'At least one public table has RLS disabled';
  END IF;

  FOREACH v_name IN ARRAY expected_views LOOP
    IF pg_catalog.to_regclass('public.' || v_name) IS NULL THEN
      RAISE EXCEPTION 'Missing public projection view public.%', v_name;
    END IF;
  END LOOP;

  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = ANY(expected_views)
    AND c.relkind = 'v';
  IF v_count <> pg_catalog.cardinality(expected_views) THEN
    RAISE EXCEPTION 'Public projection view count mismatch: %', v_count;
  END IF;

  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_policies p
  WHERE p.schemaname = 'public'
    AND p.policyname = ANY(expected_public_policies);
  IF v_count <> pg_catalog.cardinality(expected_public_policies) THEN
    RAISE EXCEPTION 'Expected % final public editorial policies after RBAC replacement, found %',
      pg_catalog.cardinality(expected_public_policies), v_count;
  END IF;

  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_policies p
  WHERE p.schemaname = 'storage'
    AND p.tablename = 'objects'
    AND p.policyname = ANY(expected_storage_policies);
  IF v_count <> pg_catalog.cardinality(expected_storage_policies) THEN
    RAISE EXCEPTION 'Expected exactly five current BBK Storage policies, found %', v_count;
  END IF;

  IF (SELECT pg_catalog.count(*) FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects') <> 5 THEN
    RAISE EXCEPTION 'Unexpected additional Storage policy exists on storage.objects';
  END IF;

  SELECT * INTO v_bucket FROM storage.buckets WHERE id = 'newsroom-media';
  IF NOT FOUND OR v_bucket.name <> 'newsroom-media' OR v_bucket.public IS DISTINCT FROM true
     OR v_bucket.file_size_limit IS DISTINCT FROM 10485760
     OR v_bucket.allowed_mime_types IS DISTINCT FROM ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[] THEN
    RAISE EXCEPTION 'newsroom-media bucket metadata differs from reviewed production baseline';
  END IF;

  IF (SELECT pg_catalog.count(*) FROM public.editorial_categories) <> 11 THEN
    RAISE EXCEPTION 'Production category seed count is not 11';
  END IF;
  IF (SELECT pg_catalog.count(*) FROM public.editorial_site_content WHERE id = 'global') <> 1 THEN
    RAISE EXCEPTION 'Global editorial site content seed is missing';
  END IF;
  IF (SELECT pg_catalog.count(*) FROM public.editorial_articles) <> 0 THEN
    RAISE EXCEPTION 'Production schema rehearsal must not seed article/user content';
  END IF;
  IF (SELECT pg_catalog.count(*) FROM storage.objects WHERE bucket_id = 'newsroom-media') <> 0 THEN
    RAISE EXCEPTION 'Production schema rehearsal must not seed Storage objects';
  END IF;

  SELECT * INTO STRICT v_rls_function
  FROM pg_catalog.pg_proc
  WHERE oid = 'public.rls_auto_enable()'::regprocedure;
  IF v_rls_function.proowner <> 'postgres'::regrole
     OR v_rls_function.prosecdef IS NOT TRUE
     OR NOT ('search_path=pg_catalog' = ANY(COALESCE(v_rls_function.proconfig, ARRAY[]::text[])))
     OR pg_catalog.md5(v_rls_function.prosrc) <> '23eb07c247315e6487a266866af55de5'
     OR pg_catalog.has_function_privilege('anon', v_rls_function.oid, 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', v_rls_function.oid, 'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role', v_rls_function.oid, 'EXECUTE')
     OR NOT pg_catalog.has_function_privilege('postgres', v_rls_function.oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'Audited production RLS function owner/body/search_path/ACL changed';
  END IF;

  IF pg_catalog.to_regprocedure('public.rls_auto_enable()') IS NULL
     OR pg_catalog.to_regprocedure('bbk_internal.rls_auto_enable()') IS NOT NULL THEN
    RAISE EXCEPTION 'Audited RLS event-trigger function must remain public.rls_auto_enable(), not be moved or wrapped';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef IS TRUE
      AND p.prorettype IN ('trigger'::regtype, 'event_trigger'::regtype)
      AND (
        pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
        OR pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
        OR pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')
      )
  ) THEN
    RAISE EXCEPTION 'Trigger-bound SECURITY DEFINER functions must not be directly executable by API roles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_event_trigger e
    WHERE e.evtname = 'ensure_rls'
      AND e.evtenabled = 'O'
      AND e.evtevent = 'ddl_command_end'
      AND e.evtowner = 'postgres'::regrole
      AND e.evtfoid = 'public.rls_auto_enable()'::regprocedure
      AND e.evttags @> ARRAY['CREATE TABLE','CREATE TABLE AS','SELECT INTO']::text[]
  ) THEN
    RAISE EXCEPTION 'ensure_rls event trigger is missing or changed';
  END IF;

  IF pg_catalog.has_table_privilege('anon','public.editorial_articles','SELECT')
     OR pg_catalog.has_table_privilege('anon','public.editorial_roles','SELECT')
     OR pg_catalog.has_table_privilege('anon','public.editorial_complaints','SELECT')
     OR NOT pg_catalog.has_table_privilege('anon','public.public_editorial_articles','SELECT')
     OR NOT pg_catalog.has_table_privilege('anon','public.public_editorial_categories','SELECT')
     OR NOT pg_catalog.has_table_privilege('anon','public.public_site_content','SELECT') THEN
    RAISE EXCEPTION 'Anonymous table/view grants do not match the reviewed public/private split';
  END IF;

  v_function := 'public.bbk_storage_policy_ready()'::regprocedure;
  IF pg_catalog.has_function_privilege('anon', v_function, 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', v_function, 'EXECUTE')
     OR NOT pg_catalog.has_function_privilege('service_role', v_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Storage readiness RPC ACL does not match service-role-only requirement';
  END IF;

  RAISE NOTICE 'PASS: current production baseline, RLS event trigger, role grants, and five Storage policies verified';
END;
$bbk_native_postflight$;

SET ROLE anon;
SELECT pg_catalog.count(*) FROM public.public_editorial_articles;
SELECT pg_catalog.count(*) FROM public.public_editorial_categories;
SELECT pg_catalog.count(*) FROM public.public_site_content;
RESET ROLE;

SET ROLE service_role;
DO $assert_storage_readiness$
BEGIN
  IF public.bbk_storage_policy_ready() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Storage policy readiness RPC returned false as service_role';
  END IF;
END;
$assert_storage_readiness$;
RESET ROLE;

-- Negative test: any unreviewed sixth policy must force readiness to false.
CREATE POLICY bbk_native_unexpected_extra_policy ON storage.objects
  FOR SELECT TO anon USING (true);
SET ROLE service_role;
DO $assert_storage_readiness_fails_closed$
BEGIN
  IF public.bbk_storage_policy_ready() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Storage readiness accepted an unreviewed sixth policy';
  END IF;
END;
$assert_storage_readiness_fails_closed$;
RESET ROLE;
DROP POLICY bbk_native_unexpected_extra_policy ON storage.objects;

-- Negative test: an UPDATE policy without the exact bucket predicate is unsafe.
DROP POLICY bbk_newsroom_media_editor_update ON storage.objects;
CREATE POLICY bbk_newsroom_media_editor_update ON storage.objects FOR UPDATE TO authenticated
  USING (public.is_bbk_editor())
  WITH CHECK (public.is_bbk_editor());
SET ROLE service_role;
DO $assert_storage_readiness_rejects_unscoped_update$
BEGIN
  IF public.bbk_storage_policy_ready() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Storage readiness accepted UPDATE without the newsroom-media bucket predicate';
  END IF;
END;
$assert_storage_readiness_rejects_unscoped_update$;
RESET ROLE;
DROP POLICY bbk_newsroom_media_editor_update ON storage.objects;
CREATE POLICY bbk_newsroom_media_editor_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id='newsroom-media' AND public.is_bbk_editor())
  WITH CHECK (bucket_id='newsroom-media' AND public.is_bbk_editor());

-- Restore the exact expected state and prove readiness returns true again.
SET ROLE service_role;
DO $assert_storage_readiness_restored$
BEGIN
  IF public.bbk_storage_policy_ready() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Storage readiness did not recover after exact UPDATE policy was restored';
  END IF;
END;
$assert_storage_readiness_restored$;
RESET ROLE;
