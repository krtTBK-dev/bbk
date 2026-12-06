-- REVIEW CANDIDATE ONLY. Never run as an ad-hoc production rollback.
-- This down-migration is intentionally fail-closed once editorial data exists.
-- Before use: stop writes, export/backup, roll back app code, verify the exact
-- objects and confirm editorial tables/content and the Storage bucket are empty
-- and site settings remain at their initial values. Otherwise restore from
-- the approved snapshot or ship a forward repair; do not drop live content.
-- Supabase owns storage.objects ACLs and policies. This rollback never mutates
-- them; remove the platform-managed newsroom policies in the Storage dashboard
-- first, then use this only after the editorial-data preflight passes.

BEGIN;

DO $preflight$
BEGIN
  IF pg_catalog.to_regclass('public.editorial_articles') IS NULL
     OR pg_catalog.to_regclass('public.editorial_reviews') IS NULL
     OR pg_catalog.to_regclass('public.editorial_media') IS NULL
     OR pg_catalog.to_regclass('public.editorial_roles') IS NULL
     OR pg_catalog.to_regclass('public.editorial_categories') IS NULL
     OR pg_catalog.to_regclass('public.public_editorial_categories') IS NULL
     OR pg_catalog.to_regclass('public.public_editorial_articles') IS NULL
     OR pg_catalog.to_regclass('public.editorial_site_content') IS NULL
     OR pg_catalog.to_regclass('public.editorial_install_manifest') IS NULL
     OR pg_catalog.to_regclass('public.public_site_content') IS NULL
     OR pg_catalog.to_regclass('storage.buckets') IS NULL
     OR pg_catalog.to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION 'Expected 0004 objects are incomplete; stop and inspect manually';
  END IF;

  -- Bucket provenance is tracked by the migration; Storage policies are
  -- platform-managed and intentionally not recorded or dropped by this script.
  IF (SELECT count(*) FROM public.editorial_site_content) <> 1
     OR (SELECT count(*) FROM public.editorial_install_manifest) <> 1
     OR NOT EXISTS (
       SELECT 1
       FROM storage.buckets AS b
       JOIN public.editorial_install_manifest AS m
         ON m.id = '0004_editorial_baseline_hardened'
        AND m.storage_bucket_created_at = b.created_at
       WHERE b.id = 'newsroom-media'
         AND b.name = 'newsroom-media'
         AND b.public IS TRUE
         AND b.file_size_limit = 10485760
         AND b.allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[]
     ) THEN
    RAISE EXCEPTION 'Storage bucket ownership or editorial manifest changed; rollback refused';
  END IF;

  IF EXISTS (
       WITH expected(id, name, slug, bureau_id, description, sort_order) AS (
         VALUES
           ('community','Berita Komuniti','berita-komuniti',NULL::text,'Berita, rekod dan isu setempat Taman Bukit Kepayang.',10),
           ('economy','Ekonomi','ekonomi','economy','Usahawan, peluang perniagaan dan ekonomi tempatan.',20),
           ('health','Kesihatan & Alam Sekitar','kesihatan-alam-sekitar','health','Kesihatan masyarakat dan alam sekitar.',30),
           ('culture','Kebudayaan & Sosial','kebudayaan-sosial','culture','Perayaan, seni, warisan dan hubungan masyarakat.',40),
           ('education','Pendidikan','pendidikan','education','Pendidikan, program ilmu dan pembangunan belia.',50),
           ('welfare','Kebajikan','kebajikan','welfare','Bantuan dan program kesejahteraan masyarakat.',60),
           ('security','Keselamatan','keselamatan','security','Keselamatan kejiranan dan maklumat awam.',70),
           ('sports','Sukan & Rekreasi','sukan-rekreasi','sports','Sukan dan rekreasi penduduk.',80),
           ('religion','Agama','agama','religion','Aktiviti surau, masjid dan program keagamaan.',90),
           ('development','Pembangunan','pembangunan',NULL::text,'Projek, infrastruktur dan kemudahan awam.',100),
           ('voices','Suara Penduduk','suara-penduduk',NULL::text,'Pandangan dan isu kepentingan bersama.',110)
       ), actual AS (
         SELECT id, name, slug, bureau_id, description, active, sort_order FROM public.editorial_categories
       )
       SELECT 1 FROM expected AS e FULL OUTER JOIN actual AS a USING (id)
       WHERE e.id IS NULL OR a.id IS NULL OR e.name IS DISTINCT FROM a.name
          OR e.slug IS DISTINCT FROM a.slug OR e.bureau_id IS DISTINCT FROM a.bureau_id
          OR e.description IS DISTINCT FROM a.description OR e.sort_order IS DISTINCT FROM a.sort_order
          OR a.active IS DISTINCT FROM true
     )
     OR EXISTS (SELECT 1 FROM public.editorial_articles)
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

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'storage.objects'::regclass
  ) THEN
    RAISE EXCEPTION 'Storage policies are platform-managed; remove BBK policies in Supabase Storage Policies before rollback';
  END IF;
END;
$preflight$;

-- Revoke the role row but intentionally retain auth.users and its account.
DELETE FROM public.editorial_roles;
DELETE FROM storage.buckets WHERE id = 'newsroom-media';
DROP VIEW public.public_editorial_articles;
DROP VIEW public.public_editorial_categories;
DROP VIEW public.public_site_content;
DROP FUNCTION public.save_editorial_change(jsonb, jsonb);
DROP FUNCTION public.save_editorial_category(jsonb);
DROP FUNCTION public.deactivate_editorial_category(text);
DROP FUNCTION public.delete_editorial_article(text, text);
DROP FUNCTION public.save_editorial_site_content(jsonb);
DROP TABLE public.editorial_site_content;
DROP TABLE public.editorial_install_manifest;
DROP TABLE public.editorial_reviews;
DROP TABLE public.editorial_categories;
DROP TABLE public.editorial_media;
DROP TABLE public.editorial_articles;
DROP TABLE public.editorial_roles;
-- Policies are owned by the dropped tables; the helper can now be removed.
DROP FUNCTION public.is_bbk_chief_editor();

COMMIT;
