-- Assertions only; this file is executed exclusively against the disposable Local Stack.
\set ON_ERROR_STOP on

DO $postflight$
DECLARE
  expected_tables text[] := ARRAY[
    'editorial_roles', 'editorial_categories', 'editorial_articles',
    'editorial_media', 'editorial_reviews', 'editorial_site_content',
    'editorial_install_manifest'
  ];
  expected_views text[] := ARRAY[
    'public_editorial_articles', 'public_editorial_categories', 'public_site_content'
  ];
  expected_functions text[] := ARRAY[
    'is_bbk_chief_editor()', 'save_editorial_category(jsonb)',
    'deactivate_editorial_category(text)', 'save_editorial_change(jsonb,jsonb)',
    'delete_editorial_article(text,text)', 'save_editorial_site_content(jsonb)'
  ];
  expected_public_policies text[] := ARRAY[
    'editorial_categories_chief_editor_read', 'editorial_site_content_chief_editor_read',
    'editorial_roles_self_read', 'editorial_articles_chief_editor_read',
    'editorial_media_chief_editor', 'editorial_reviews_chief_editor_read'
  ];
  expected_storage_policies text[] := ARRAY[
    'newsroom_media_public_read', 'newsroom_media_chief_editor_insert',
    'newsroom_media_chief_editor_update', 'newsroom_media_chief_editor_delete'
  ];
  actual_count integer;
  item text;
  function_oid oid;
  b record;
BEGIN
  FOREACH item IN ARRAY expected_tables LOOP
    IF pg_catalog.to_regclass('public.' || item) IS NULL THEN
      RAISE EXCEPTION 'Missing expected table public.%', item;
    END IF;
  END LOOP;
  FOREACH item IN ARRAY expected_views LOOP
    IF pg_catalog.to_regclass('public.' || item) IS NULL THEN
      RAISE EXCEPTION 'Missing expected view public.%', item;
    END IF;
  END LOOP;

  SELECT pg_catalog.count(*) INTO actual_count
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = ANY(expected_tables) AND c.relkind IN ('r','p');
  IF actual_count <> pg_catalog.cardinality(expected_tables) THEN
    RAISE EXCEPTION 'Expected % public tables, found %', pg_catalog.cardinality(expected_tables), actual_count;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = ANY(expected_tables)
      AND c.relkind IN ('r','p') AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS is disabled on one or more expected editorial tables';
  END IF;

  SELECT pg_catalog.count(*) INTO actual_count
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = ANY(expected_views) AND c.relkind = 'v';
  IF actual_count <> pg_catalog.cardinality(expected_views) THEN
    RAISE EXCEPTION 'Expected % public views, found %', pg_catalog.cardinality(expected_views), actual_count;
  END IF;

  FOREACH item IN ARRAY expected_functions LOOP
    function_oid := pg_catalog.to_regprocedure('public.' || item);
    IF function_oid IS NULL THEN
      RAISE EXCEPTION 'Missing expected function public.%', item;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_roles r ON r.oid = p.proowner
      WHERE p.oid = function_oid AND r.rolname = 'postgres'
        AND p.prosecdef AND p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
    ) THEN
      RAISE EXCEPTION 'Security metadata differs for public.%', item;
    END IF;
    IF pg_catalog.has_function_privilege('anon', function_oid, 'EXECUTE')
       OR pg_catalog.has_function_privilege('service_role', function_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected anon/service_role EXECUTE for public.%', item;
    END IF;
  END LOOP;

  SELECT pg_catalog.count(*) INTO actual_count
  FROM pg_catalog.pg_policies p
  WHERE p.schemaname = 'public' AND p.policyname = ANY(expected_public_policies);
  IF actual_count <> pg_catalog.cardinality(expected_public_policies) THEN
    RAISE EXCEPTION 'Expected % editorial public policies, found %', pg_catalog.cardinality(expected_public_policies), actual_count;
  END IF;
  SELECT pg_catalog.count(*) INTO actual_count
  FROM pg_catalog.pg_policies p
  WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
    AND p.policyname = ANY(expected_storage_policies);
  IF actual_count <> pg_catalog.cardinality(expected_storage_policies) THEN
    RAISE EXCEPTION 'Expected % newsroom Storage policies, found %', pg_catalog.cardinality(expected_storage_policies), actual_count;
  END IF;
  IF EXISTS (
    WITH expected(schemaname, tablename, policyname, cmd, roles_text, needs_qual, needs_check) AS (
      VALUES
        ('public','editorial_categories','editorial_categories_chief_editor_read','SELECT','{authenticated}',true,false),
        ('public','editorial_site_content','editorial_site_content_chief_editor_read','SELECT','{authenticated}',true,false),
        ('public','editorial_roles','editorial_roles_self_read','SELECT','{authenticated}',true,false),
        ('public','editorial_articles','editorial_articles_chief_editor_read','SELECT','{authenticated}',true,false),
        ('public','editorial_media','editorial_media_chief_editor','ALL','{authenticated}',true,true),
        ('public','editorial_reviews','editorial_reviews_chief_editor_read','SELECT','{authenticated}',true,false),
        ('storage','objects','newsroom_media_public_read','SELECT','{anon,authenticated}',true,false),
        ('storage','objects','newsroom_media_chief_editor_insert','INSERT','{authenticated}',false,true),
        ('storage','objects','newsroom_media_chief_editor_update','UPDATE','{authenticated}',true,true),
        ('storage','objects','newsroom_media_chief_editor_delete','DELETE','{authenticated}',true,false)
    )
    SELECT 1 FROM expected e
    LEFT JOIN pg_catalog.pg_policies p
      ON p.schemaname = e.schemaname AND p.tablename = e.tablename AND p.policyname = e.policyname
    WHERE p.policyname IS NULL OR p.cmd <> e.cmd OR p.roles::text <> e.roles_text
       OR (e.needs_qual AND p.qual IS NULL)
       OR (NOT e.needs_qual AND p.qual IS NOT NULL)
       OR (e.needs_check AND p.with_check IS NULL)
       OR (NOT e.needs_check AND p.with_check IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'A reviewed policy is missing or its command/roles/predicate shape differs';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'storage' AND c.relname = 'objects' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS is not enabled on storage.objects';
  END IF;

  SELECT * INTO b FROM storage.buckets WHERE id = 'newsroom-media';
  IF NOT FOUND OR b.name <> 'newsroom-media' OR b.public IS DISTINCT FROM true
     OR b.file_size_limit IS DISTINCT FROM 10485760
     OR b.allowed_mime_types IS DISTINCT FROM ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[] THEN
    RAISE EXCEPTION 'newsroom-media bucket metadata differs from reviewed baseline';
  END IF;
  IF (SELECT pg_catalog.count(*) FROM storage.objects WHERE bucket_id = 'newsroom-media') <> 0 THEN
    RAISE EXCEPTION 'Expected no Storage bytes in the empty-state rehearsal';
  END IF;
  IF (SELECT pg_catalog.count(*) FROM public.editorial_install_manifest
      WHERE id = '0004_editorial_baseline_hardened') <> 1 THEN
    RAISE EXCEPTION 'Missing editorial install manifest row';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.editorial_install_manifest m
    WHERE m.id = '0004_editorial_baseline_hardened'
      AND m.storage_policy_oids IS DISTINCT FROM ARRAY(
        SELECT p.oid FROM pg_catalog.pg_policy p
        WHERE p.polrelid = 'storage.objects'::regclass
          AND p.polname::text = ANY(expected_storage_policies)
        ORDER BY p.polname
      )
  ) THEN
    RAISE EXCEPTION 'Storage policy OID manifest differs from installed policies';
  END IF;
  IF (SELECT pg_catalog.count(*) FROM public.editorial_categories) <> 11 THEN
    RAISE EXCEPTION 'Editorial categories seed count differs from reviewed baseline';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_event_trigger e
    JOIN pg_catalog.pg_roles event_owner ON event_owner.oid = e.evtowner
    JOIN pg_catalog.pg_proc p ON p.oid = e.evtfoid
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_catalog.pg_roles function_owner ON function_owner.oid = p.proowner
    WHERE e.evtname = 'ensure_rls' AND e.evtenabled = 'O'
      AND event_owner.rolname = 'postgres'
      AND n.nspname = 'public' AND p.proname = 'rls_auto_enable'
      AND function_owner.rolname = 'postgres' AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=pg_catalog']::text[]
  ) THEN
    RAISE EXCEPTION 'ensure_rls is missing, disabled, or points elsewhere';
  END IF;
  function_oid := 'public.rls_auto_enable()'::regprocedure;
  IF pg_catalog.has_function_privilege('anon', function_oid, 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', function_oid, 'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role', function_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'API role can execute the remediated event-trigger function';
  END IF;

  RAISE NOTICE 'BBK local postflight assertions passed';
END;
$postflight$;
