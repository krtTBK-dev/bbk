-- REVIEW CANDIDATE ONLY. Never run as an ad-hoc production rollback.
-- This down-migration is intentionally fail-closed once editorial data exists.
-- Before use: stop writes, export/backup, roll back app code, verify the exact
-- objects and confirm editorial tables/content and the Storage bucket are empty
-- and site settings remain at their initial values. Otherwise restore from
-- the approved snapshot or ship a forward repair; do not drop live content.

BEGIN;

DO $preflight$
BEGIN
  IF pg_catalog.to_regclass('public.editorial_articles') IS NULL
     OR pg_catalog.to_regclass('public.editorial_reviews') IS NULL
     OR pg_catalog.to_regclass('public.editorial_media') IS NULL
     OR pg_catalog.to_regclass('public.editorial_roles') IS NULL
     OR pg_catalog.to_regclass('public.public_editorial_articles') IS NULL
     OR pg_catalog.to_regclass('public.editorial_site_content') IS NULL
     OR pg_catalog.to_regclass('public.editorial_install_manifest') IS NULL
     OR pg_catalog.to_regclass('public.public_site_content') IS NULL
     OR pg_catalog.to_regclass('storage.buckets') IS NULL
     OR pg_catalog.to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION 'Expected 0004 objects are incomplete; stop and inspect manually';
  END IF;
  IF (SELECT count(*) FROM public.editorial_site_content) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM storage.buckets AS b
       JOIN public.editorial_install_manifest AS m
         ON m.id = '0004_editorial_baseline_hardened'
        AND m.storage_bucket_created_at = b.created_at
        WHERE b.id = 'newsroom-media' AND b.public IS TRUE
          AND b.file_size_limit = 10485760
          AND b.allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[]
     )
     OR (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'newsroom_media_%') <> 4 THEN
    RAISE EXCEPTION 'Expected site-content/bucket/policy objects differ; stop and inspect manually';
  END IF;
  IF EXISTS (SELECT 1 FROM public.editorial_articles)
     OR EXISTS (SELECT 1 FROM public.editorial_reviews)
     OR EXISTS (SELECT 1 FROM public.editorial_media)
     OR EXISTS (SELECT 1 FROM public.editorial_site_content WHERE payload <> pg_catalog.jsonb_build_object(
       'settings', pg_catalog.jsonb_build_object(
         'editorName', 'Ketua Editor', 'organizationVerified', false,
         'facebookUrl', 'https://www.facebook.com/krttbk', 'instagramUrl', '',
         'whatsappUrl', '', 'contactEmail', 'krtbukitkepayang@gmail.com'
       ), 'announcements', '[]'::jsonb
     ))
     OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'newsroom-media') THEN
    RAISE EXCEPTION 'Editorial data exists; destructive rollback refused';
  END IF;
END;
$preflight$;

-- Revoke the role row but intentionally retain auth.users and its account.
DELETE FROM public.editorial_roles;
DROP POLICY newsroom_media_public_read ON storage.objects;
DROP POLICY newsroom_media_chief_editor_insert ON storage.objects;
DROP POLICY newsroom_media_chief_editor_update ON storage.objects;
DROP POLICY newsroom_media_chief_editor_delete ON storage.objects;
DELETE FROM storage.buckets WHERE id = 'newsroom-media';
DROP VIEW public.public_editorial_articles;
DROP VIEW public.public_site_content;
DROP FUNCTION public.save_editorial_change(jsonb, jsonb);
DROP FUNCTION public.delete_editorial_article(text, text);
DROP FUNCTION public.save_editorial_site_content(jsonb);
DROP TABLE public.editorial_site_content;
DROP TABLE public.editorial_install_manifest;
DROP TABLE public.editorial_reviews;
DROP TABLE public.editorial_media;
DROP TABLE public.editorial_articles;
DROP TABLE public.editorial_roles;
-- Policies are owned by the dropped tables; the helper can now be removed.
DROP FUNCTION public.is_bbk_chief_editor();

COMMIT;
