-- REVIEW CANDIDATE ONLY. Never run as an ad-hoc production rollback.
-- This down-migration is intentionally fail-closed once editorial data exists.
-- Before use: stop writes, export/backup, roll back app code, verify the exact
-- objects and confirm editorial tables/content and the Storage bucket are empty
-- and site settings remain at their initial values. Otherwise restore from
-- the approved snapshot or ship a forward repair; do not drop live content.
-- The anon Storage write revocation is intentional hardening and is retained
-- after rollback; this file never restores anon INSERT/UPDATE/DELETE rights.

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

  IF pg_catalog.has_table_privilege('anon', 'storage.objects', 'INSERT')
     OR pg_catalog.has_table_privilege('anon', 'storage.objects', 'UPDATE')
     OR pg_catalog.has_table_privilege('anon', 'storage.objects', 'DELETE') THEN
    RAISE EXCEPTION 'Anon Storage write privileges are present; refusing rollback';
  END IF;

  -- Refuse changed/replaced buckets or policies. Policy OIDs in the manifest
  -- prove the four current rows are the exact catalog objects created by 0004;
  -- pg_policies comparisons verify their complete effective definitions.
  IF (SELECT count(*) FROM public.editorial_site_content) <> 1
     OR (SELECT count(*) FROM public.editorial_install_manifest) <> 1
     OR NOT EXISTS (
       SELECT 1
       FROM storage.buckets AS b
       JOIN public.editorial_install_manifest AS m
         ON m.id = '0004_editorial_baseline_hardened'
        AND m.storage_bucket_created_at = b.created_at
        AND m.storage_policy_oids = ARRAY(
          SELECT p.oid
          FROM pg_catalog.pg_policy AS p
          WHERE p.polrelid = 'storage.objects'::regclass
            AND p.polname::text = ANY (ARRAY[
              'newsroom_media_public_read',
              'newsroom_media_chief_editor_insert',
              'newsroom_media_chief_editor_update',
              'newsroom_media_chief_editor_delete'
            ])
          ORDER BY p.polname
        )
       WHERE b.id = 'newsroom-media'
         AND b.name = 'newsroom-media'
         AND b.public IS TRUE
         AND b.file_size_limit = 10485760
         AND b.allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[]
     )
     OR (SELECT count(*) FROM pg_catalog.pg_policies
          WHERE schemaname = 'storage' AND tablename = 'objects'
            AND policyname LIKE 'newsroom_media_%') <> 4
     OR EXISTS (
       WITH expected(policyname, schemaname, tablename, permissive, cmd, roles, using_expr, check_expr) AS (
         VALUES
           ('newsroom_media_public_read'::text, 'storage'::text, 'objects'::text, 'PERMISSIVE'::text,
            'SELECT'::text, ARRAY['anon','authenticated']::text[],
            'bucket_id=''newsroom-media''::text'::text, ''::text),
           ('newsroom_media_chief_editor_insert'::text, 'storage'::text, 'objects'::text, 'PERMISSIVE'::text,
            'INSERT'::text, ARRAY['authenticated']::text[], ''::text,
            'bucket_id=''newsroom-media''::textandis_bbk_chief_editor'::text),
           ('newsroom_media_chief_editor_update'::text, 'storage'::text, 'objects'::text, 'PERMISSIVE'::text,
            'UPDATE'::text, ARRAY['authenticated']::text[],
            'bucket_id=''newsroom-media''::textandis_bbk_chief_editor'::text,
            'bucket_id=''newsroom-media''::textandis_bbk_chief_editor'::text),
           ('newsroom_media_chief_editor_delete'::text, 'storage'::text, 'objects'::text, 'PERMISSIVE'::text,
            'DELETE'::text, ARRAY['authenticated']::text[],
            'bucket_id=''newsroom-media''::textandis_bbk_chief_editor'::text, ''::text)
       ), actual AS (
         SELECT policyname::text AS policyname,
                schemaname::text AS schemaname,
                tablename::text AS tablename,
                permissive::text AS permissive,
                cmd::text AS cmd,
                ARRAY(SELECT r::text FROM pg_catalog.unnest(roles) AS r ORDER BY r::text) AS roles,
                pg_catalog.lower(pg_catalog.regexp_replace(
                  pg_catalog.replace(COALESCE(qual, ''), 'public.', ''), '[[:space:]()]', '', 'g'
                )) AS using_expr,
                pg_catalog.lower(pg_catalog.regexp_replace(
                  pg_catalog.replace(COALESCE(with_check, ''), 'public.', ''), '[[:space:]()]', '', 'g'
                )) AS check_expr
         FROM pg_catalog.pg_policies
         WHERE schemaname = 'storage' AND tablename = 'objects'
           AND policyname LIKE 'newsroom_media_%'
       )
       SELECT 1
       FROM expected AS e
       FULL OUTER JOIN actual AS a USING (policyname)
       WHERE e.policyname IS NULL OR a.policyname IS NULL
          OR e.schemaname IS DISTINCT FROM a.schemaname
          OR e.tablename IS DISTINCT FROM a.tablename
          OR e.permissive IS DISTINCT FROM a.permissive
          OR e.cmd IS DISTINCT FROM a.cmd
          OR e.roles IS DISTINCT FROM a.roles
          OR e.using_expr IS DISTINCT FROM a.using_expr
          OR e.check_expr IS DISTINCT FROM a.check_expr
     ) THEN
    RAISE EXCEPTION 'Storage bucket ownership or policy definition changed; rollback refused';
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
