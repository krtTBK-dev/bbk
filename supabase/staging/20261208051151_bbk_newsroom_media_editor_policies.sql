-- RECONSTRUCTED SOURCE: this is a verification-only migration marker.
-- The original Storage policies are platform-owned and are NOT created here.
-- Install the exact four policies through Supabase Dashboard using
-- supabase/staging/storage_policies_editorial.sql before applying this marker.
-- Reconstructed from live staging pg_policies on 2026-12-11.
-- Do not run CREATE POLICY or mutate storage.objects ACLs from this migration.

BEGIN;

DO $storage_policy_preflight$
DECLARE
  v_policy_count integer;
BEGIN
  SELECT count(*) INTO v_policy_count
    FROM pg_catalog.pg_policies
   WHERE schemaname='storage' AND tablename='objects';

  IF v_policy_count <> 4 THEN
    RAISE EXCEPTION 'BBK newsroom Storage policy baseline must contain exactly four policies; found %',v_policy_count;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies p
     WHERE p.schemaname='storage' AND p.tablename='objects'
       AND p.policyname='bbk_newsroom_media_editor_select'
       AND p.roles=ARRAY['authenticated']::name[]
       AND p.cmd='SELECT'
       AND p.qual LIKE '%bucket_id = ''newsroom-media''%'
       AND p.qual LIKE '%is_bbk_editor()%'
       AND p.with_check IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies p
     WHERE p.schemaname='storage' AND p.tablename='objects'
       AND p.policyname='bbk_newsroom_media_editor_insert'
       AND p.roles=ARRAY['authenticated']::name[]
       AND p.cmd='INSERT' AND p.qual IS NULL
       AND p.with_check LIKE '%bucket_id = ''newsroom-media''%'
       AND p.with_check LIKE '%is_bbk_editor()%'
       AND p.with_check LIKE '%owner_id%'
       AND p.with_check LIKE '%auth.uid()%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies p
     WHERE p.schemaname='storage' AND p.tablename='objects'
       AND p.policyname='bbk_newsroom_media_editor_update'
       AND p.roles=ARRAY['authenticated']::name[]
       AND p.cmd='UPDATE'
       AND p.qual LIKE '%bucket_id = ''newsroom-media''%'
       AND p.qual LIKE '%is_bbk_editor()%'
       AND p.with_check LIKE '%bucket_id = ''newsroom-media''%'
       AND p.with_check LIKE '%is_bbk_editor()%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies p
     WHERE p.schemaname='storage' AND p.tablename='objects'
       AND p.policyname='bbk_newsroom_media_editor_delete'
       AND p.roles=ARRAY['authenticated']::name[]
       AND p.cmd='DELETE'
       AND p.qual LIKE '%bucket_id = ''newsroom-media''%'
       AND p.qual LIKE '%is_bbk_editor()%'
       AND p.with_check IS NULL
  ) THEN
    RAISE EXCEPTION 'BBK newsroom Storage policies do not match the four reviewed editor predicates';
  END IF;
END;
$storage_policy_preflight$;

COMMIT;
