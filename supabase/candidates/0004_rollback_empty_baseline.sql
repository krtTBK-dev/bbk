-- REVIEW CANDIDATE ONLY. Never run as an ad-hoc production rollback.
-- This down-migration is intentionally fail-closed once editorial data exists.
-- Before use: stop writes, export/backup, roll back app code, verify the exact
-- objects and confirm all three data tables are empty. Otherwise restore from
-- the approved snapshot or ship a forward repair; do not drop live content.

BEGIN;

DO $preflight$
BEGIN
  IF pg_catalog.to_regclass('public.editorial_articles') IS NULL
     OR pg_catalog.to_regclass('public.editorial_reviews') IS NULL
     OR pg_catalog.to_regclass('public.editorial_media') IS NULL
     OR pg_catalog.to_regclass('public.editorial_roles') IS NULL
     OR pg_catalog.to_regclass('public.public_editorial_articles') IS NULL THEN
    RAISE EXCEPTION 'Expected 0004 objects are incomplete; stop and inspect manually';
  END IF;
  IF EXISTS (SELECT 1 FROM public.editorial_articles)
     OR EXISTS (SELECT 1 FROM public.editorial_reviews)
     OR EXISTS (SELECT 1 FROM public.editorial_media) THEN
    RAISE EXCEPTION 'Editorial data exists; destructive rollback refused';
  END IF;
END;
$preflight$;

-- Revoke the role row but intentionally retain auth.users and its account.
DELETE FROM public.editorial_roles;
DROP VIEW public.public_editorial_articles;
DROP FUNCTION public.save_editorial_change(jsonb, jsonb);
DROP TABLE public.editorial_reviews;
DROP TABLE public.editorial_media;
DROP TABLE public.editorial_articles;
DROP TABLE public.editorial_roles;
-- Policies are owned by the dropped tables; the helper can now be removed.
DROP FUNCTION public.is_bbk_chief_editor();

COMMIT;
