-- =============================================================================
-- BBK v52 — CANDIDATE ONLY: security remediation after 0001_initial_schema.sql
-- DO NOT RUN without CTO approval and a staging rehearsal.
-- This file is deliberately outside supabase/migrations/ so Supabase CLI does not
-- pick it up as an approved/applied migration.
-- Preconditions: migration 0001 has completed; execute as role `postgres`;
-- review API/view and storage behavior before any production use.
-- This candidate is not an authorization to change the live Supabase project.
-- =============================================================================

BEGIN;

-- Fail closed if the expected baseline is absent or the executor cannot own the
-- public API views. This candidate is specifically a follow-up to BBK 0001.
DO $preflight$
DECLARE
  required_relation text;
  missing_relations text[] := ARRAY[]::text[];
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Candidate requires execution as postgres; current_user=%', current_user;
  END IF;

  FOREACH required_relation IN ARRAY ARRAY[
    'public.profiles', 'public.user_roles', 'public.bureaus',
    'public.news_categories', 'public.reporters', 'public.articles',
    'public.article_media', 'public.assignments', 'public.editorial_reviews',
    'public.publication_history', 'public.announcements', 'public.activities',
    'public.businesses', 'public.products', 'public.complaints',
    'public.analytics_events', 'storage.objects'
  ] LOOP
    IF to_regclass(required_relation) IS NULL THEN
      missing_relations := array_append(missing_relations, required_relation);
    END IF;
  END LOOP;

  IF cardinality(missing_relations) > 0 THEN
    RAISE EXCEPTION 'BBK 0001 precondition not met; missing relations: %', missing_relations;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon')
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role')
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin') THEN
    RAISE EXCEPTION 'Expected Supabase API/owner roles are missing';
  END IF;
END
$preflight$;

-- Lock down the schema namespace and future defaults for BOTH roles observed
-- creating public objects in this project. Explicit grants are added below.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;

-- Global defaults must be revoked first: a schema-specific REVOKE cannot cancel
-- privileges inherited from a global default ACL. Repeat the revoke in public
-- and add only the intended service_role defaults at the schema level.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;

-- Repeat the default-ACL policy for existing relations. No table privileges are
-- granted to anon on the underlying article/bureau/business tables; public reads
-- below are exposed through narrowly-scoped, security-barrier views instead.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Make the identity helpers resistant to caller-controlled search_path and
-- honour the active flags already present in the schema.
CREATE OR REPLACE FUNCTION public.has_role(required public.staff_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    JOIN public.profiles AS p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND ur.role = $1
      AND p.active IS TRUE
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_editor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    JOIN public.profiles AS p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('editor', 'admin')
      AND p.active IS TRUE
  );
$function$;

CREATE OR REPLACE FUNCTION public.current_reporter_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT r.id
  FROM public.reporters AS r
  JOIN public.profiles AS p ON p.id = r.profile_id
  WHERE r.profile_id = auth.uid()
    AND r.active IS TRUE
    AND p.active IS TRUE
  LIMIT 1;
$function$;

-- SECURITY DEFINER helpers are callable by the roles whose RLS policies invoke
-- them, but are not executable via the broad default PUBLIC grant.
REVOKE EXECUTE ON FUNCTION public.has_role(public.staff_role) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_editor() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.current_reporter_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_role(public.staff_role) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_editor() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_reporter_id() TO anon, authenticated, service_role;

-- One-time first-admin bootstrap audit ledger. It contains no email/password;
-- access is restricted to the trusted database owner and the definer routine.
CREATE TABLE public.role_bootstrap_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  target_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  operator_session_user text NOT NULL,
  change_reference text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
ALTER TABLE public.role_bootstrap_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON public.role_bootstrap_audit
  FROM PUBLIC, anon, authenticated, service_role;

-- Bootstrap is intentionally not a user-facing RPC. Only a SQL-session whose
-- session_user is postgres can grant the first admin. Exactly one confirmed
-- Auth user must exist, the operator must supply that user's expected email and
-- an auditable change reference, and any pre-existing admin blocks the routine.
CREATE OR REPLACE FUNCTION public.bootstrap_first_admin(
  p_target_user_id uuid,
  p_expected_email text,
  p_display_name text,
  p_change_reference text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  target_email text;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'First-admin bootstrap is restricted to a postgres SQL session';
  END IF;

  IF p_target_user_id IS NULL
     OR pg_catalog.length(pg_catalog.btrim(p_display_name)) = 0
     OR pg_catalog.length(pg_catalog.btrim(p_change_reference)) < 8
     OR pg_catalog.length(pg_catalog.btrim(p_expected_email)) = 0 THEN
    RAISE EXCEPTION 'Target user, display name, expected email and change reference are required';
  END IF;

  -- Serialize invocations and fail closed if signup/invitation created extra users.
  PERFORM pg_catalog.pg_advisory_xact_lock(645367, 1);
  IF (SELECT pg_catalog.count(*) FROM auth.users) <> 1 THEN
    RAISE EXCEPTION 'Bootstrap requires exactly one Auth user; verify signup controls and invited identity';
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    RAISE EXCEPTION 'An admin role already exists; first-admin bootstrap is single-use';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id)
     OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_target_user_id) THEN
    RAISE EXCEPTION 'Target already has a profile or role; require separate reviewed remediation';
  END IF;

  SELECT u.email INTO target_email
  FROM auth.users AS u
  WHERE u.id = p_target_user_id
    AND u.email_confirmed_at IS NOT NULL
  FOR UPDATE;

  IF NOT FOUND
     OR pg_catalog.lower(pg_catalog.btrim(target_email))
        <> pg_catalog.lower(pg_catalog.btrim(p_expected_email)) THEN
    RAISE EXCEPTION 'Target must be the sole confirmed Auth user and match the operator-verified email';
  END IF;

  INSERT INTO public.profiles (id, display_name, email, active)
  VALUES (p_target_user_id, pg_catalog.btrim(p_display_name), target_email, true);

  INSERT INTO public.user_roles (user_id, role, granted_by)
  VALUES (p_target_user_id, 'admin', NULL);

  INSERT INTO public.role_bootstrap_audit
    (target_user_id, operator_session_user, change_reference)
  VALUES
    (p_target_user_id, session_user::text, pg_catalog.btrim(p_change_reference));
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.bootstrap_first_admin(uuid, text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bootstrap_first_admin(uuid, text, text, text)
  TO postgres;

-- The event-trigger function is intentionally not altered here. Its current
-- EXECUTE ACL is broad, but it returns event_trigger and is only registered for
-- DDL; changing its ACL requires a separate staging check of ensure_rls behavior.

-- Keep application RLS enabled. The event trigger is not a substitute for these
-- policies, explicit grants, or the security checks in the write triggers below.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bureaus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reporters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publication_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

-- Public read policies are moved off base tables where rows contain internal or
-- personal fields. In particular, do not create any public-read policy on
-- public.bureaus: its existing bureaus_editor_write FOR ALL policy is the only
-- base-table read path and requires public.is_editor(). Public readers use the
-- verified-only public_bureaus view below, which omits verified_by/verified_at.
DROP POLICY IF EXISTS bureaus_public_read ON public.bureaus;

DROP POLICY IF EXISTS articles_public_read ON public.articles;
DROP POLICY IF EXISTS article_media_public_read ON public.article_media;
DROP POLICY IF EXISTS announcements_public_read ON public.announcements;
DROP POLICY IF EXISTS activities_public_read ON public.activities;
DROP POLICY IF EXISTS businesses_public_read ON public.businesses;
DROP POLICY IF EXISTS products_public_read ON public.products;

-- Public-facing projections: fixed column lists, fixed predicates, and a trusted
-- owner. No anon/authenticated grant is made on their sensitive base tables.
CREATE OR REPLACE VIEW public.public_bureaus WITH (security_barrier = true) AS
  SELECT id, slug, name, short_name, members, coverage, verified
  FROM public.bureaus
  WHERE verified IS TRUE;

CREATE OR REPLACE VIEW public.public_articles WITH (security_barrier = true) AS
  SELECT id, slug, title, summary, body, category_id, bureau_id,
         reporter_name, hero_image, image_credit, image_source_url,
         additional_images, video_url, coverage_date, status, published_at,
         sources, quote, correction_note, corrected_at, is_lead,
         is_editor_pick, is_special_report, is_photo_story, is_sponsored,
         sponsor_disclosure, created_at
  FROM public.articles
  WHERE status = 'published'
    AND published_at IS NOT NULL
    AND published_at <= pg_catalog.now();

CREATE OR REPLACE VIEW public.public_article_media WITH (security_barrier = true) AS
  SELECT m.id, m.article_id, m.media_type, m.caption, m.credit, m.alt_text,
         m.sort_order, m.created_at
  FROM public.article_media AS m
  JOIN public.articles AS a ON a.id = m.article_id
  WHERE a.status = 'published'
    AND a.published_at IS NOT NULL
    AND a.published_at <= pg_catalog.now();

CREATE OR REPLACE VIEW public.public_announcements WITH (security_barrier = true) AS
  SELECT id, text, article_id, priority, created_at
  FROM public.announcements
  WHERE active IS TRUE;

CREATE OR REPLACE VIEW public.public_activities WITH (security_barrier = true) AS
  SELECT id, title, description, bureau_id, starts_at, location
  FROM public.activities
  WHERE published IS TRUE;

CREATE OR REPLACE VIEW public.public_business_directory WITH (security_barrier = true) AS
  SELECT id, name, category, description, area, is_premium, created_at
  FROM public.businesses
  WHERE status = 'verified';

CREATE OR REPLACE VIEW public.public_products WITH (security_barrier = true) AS
  SELECT p.id, p.business_id, p.name, p.description, p.price_note
  FROM public.products AS p
  JOIN public.businesses AS b ON b.id = p.business_id
  WHERE b.status = 'verified';

ALTER VIEW public.public_bureaus OWNER TO postgres;
ALTER VIEW public.public_articles OWNER TO postgres;
ALTER VIEW public.public_article_media OWNER TO postgres;
ALTER VIEW public.public_announcements OWNER TO postgres;
ALTER VIEW public.public_activities OWNER TO postgres;
ALTER VIEW public.public_business_directory OWNER TO postgres;
ALTER VIEW public.public_products OWNER TO postgres;

-- Constrain reporter writes to editorial fields and prevent a reporter from
-- setting publication/review/sponsorship metadata. Editors retain the existing
-- editor-all RLS policy. updated_at is managed by this trigger.
CREATE OR REPLACE FUNCTION public.enforce_bbk_article_write_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
DECLARE
  reporter_id uuid;
BEGIN
  NEW.updated_at := pg_catalog.now();
  IF current_user = 'service_role' OR auth.role() = 'service_role' OR public.is_editor() THEN
    RETURN NEW;
  END IF;

  reporter_id := public.current_reporter_id();
  IF reporter_id IS NULL THEN
    RAISE EXCEPTION 'Active reporter identity is required';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft', 'in_coverage', 'submitted', 'pending_review', 'revision') THEN
      RAISE EXCEPTION 'Reporter cannot create an article in this status';
    END IF;
    NEW.reporter_id := reporter_id;
    NEW.created_by := auth.uid();
    NEW.published_at := NULL;
    NEW.scheduled_at := NULL;
    NEW.review_note := NULL;
    NEW.correction_note := NULL;
    NEW.corrected_at := NULL;
    NEW.is_lead := false;
    NEW.is_editor_pick := false;
    NEW.is_special_report := false;
    NEW.is_photo_story := false;
    NEW.is_sponsored := false;
    NEW.sponsor_disclosure := NULL;
    RETURN NEW;
  END IF;

  IF OLD.reporter_id IS DISTINCT FROM reporter_id
     OR NEW.reporter_id IS DISTINCT FROM reporter_id THEN
    RAISE EXCEPTION 'Reporter may only edit their own article';
  END IF;
  IF NEW.status NOT IN ('draft', 'in_coverage', 'submitted', 'pending_review', 'revision') THEN
    RAISE EXCEPTION 'Reporter cannot set this article status';
  END IF;
  IF (pg_catalog.to_jsonb(NEW) - ARRAY[
        'title', 'summary', 'body', 'category_id', 'bureau_id', 'reporter_name',
        'hero_image', 'image_credit', 'image_source_url', 'additional_images',
        'video_url', 'coverage_date', 'status', 'sources', 'quote', 'updated_at'
      ]) IS DISTINCT FROM
     (pg_catalog.to_jsonb(OLD) - ARRAY[
        'title', 'summary', 'body', 'category_id', 'bureau_id', 'reporter_name',
        'hero_image', 'image_credit', 'image_source_url', 'additional_images',
        'video_url', 'coverage_date', 'status', 'sources', 'quote', 'updated_at'
      ]) THEN
    RAISE EXCEPTION 'Reporter attempted to modify editor-controlled article fields';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_bbk_assignment_write_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
DECLARE
  reporter_id uuid;
BEGIN
  NEW.updated_at := pg_catalog.now();
  IF current_user = 'service_role' OR auth.role() = 'service_role' OR public.is_editor() THEN
    RETURN NEW;
  END IF;

  reporter_id := public.current_reporter_id();
  IF reporter_id IS NULL
     OR OLD.reporter_id IS DISTINCT FROM reporter_id
     OR NEW.reporter_id IS DISTINCT FROM reporter_id THEN
    RAISE EXCEPTION 'Active reporter may only edit their own assignment';
  END IF;
  IF NEW.status NOT IN ('in_coverage', 'submitted', 'pending_review', 'revision') THEN
    RAISE EXCEPTION 'Reporter cannot set this assignment status';
  END IF;
  IF (pg_catalog.to_jsonb(NEW) - ARRAY['status', 'article_id', 'updated_at']) IS DISTINCT FROM
     (pg_catalog.to_jsonb(OLD) - ARRAY['status', 'article_id', 'updated_at']) THEN
    RAISE EXCEPTION 'Reporter may only update assignment status/article link';
  END IF;
  IF NEW.article_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.articles AS a
    WHERE a.id = NEW.article_id AND a.reporter_id = reporter_id
  ) THEN
    RAISE EXCEPTION 'Reporter may only link their own article';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.enforce_bbk_article_write_fields() FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.enforce_bbk_assignment_write_fields() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_bbk_article_write_fields ON public.articles;
CREATE TRIGGER trg_bbk_article_write_fields
  BEFORE INSERT OR UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_bbk_article_write_fields();

DROP TRIGGER IF EXISTS trg_bbk_assignment_write_fields ON public.assignments;
CREATE TRIGGER trg_bbk_assignment_write_fields
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_bbk_assignment_write_fields();

-- Profiles remain readable under the existing profiles_self_read policy:
-- users see their own row and editors may see rows allowed by is_editor().
-- A profile can edit only its display name. Auth email changes must go through
-- Supabase Auth and a trusted profile-sync flow, not a client table UPDATE.
GRANT SELECT ON public.profiles TO authenticated;
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (display_name) ON public.profiles TO authenticated;

-- Explicit table grants. RLS remains the row-level authorization boundary;
-- table grants only make the relevant operation available to the API role.
GRANT SELECT ON public.news_categories TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bureaus TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.news_categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reporters TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.articles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.article_media TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.assignments TO authenticated;
GRANT SELECT, INSERT ON public.editorial_reviews TO authenticated;
GRANT SELECT, INSERT ON public.publication_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.announcements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.businesses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, UPDATE ON public.complaints TO authenticated;
GRANT SELECT ON public.analytics_events TO authenticated;
GRANT SELECT ON public.public_bureaus, public.public_articles,
  public.public_article_media, public.public_announcements,
  public.public_activities, public.public_business_directory,
  public.public_products TO anon, authenticated;

-- Public categories are non-sensitive; other public data uses the projections.
GRANT SELECT ON public.public_bureaus, public.public_articles,
  public.public_article_media, public.public_announcements,
  public.public_activities, public.public_business_directory,
  public.public_products TO anon;

-- Restrict reporter uploads to their own Storage path. No bucket is created by
-- this candidate; bucket provisioning and public URL/signing design remain a
-- separate, explicitly approved operation.
DROP POLICY IF EXISTS media_staff_write ON storage.objects;
CREATE POLICY media_staff_write ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'newsroom-media'
    AND (
      public.is_editor()
      OR (
        owner = auth.uid()
        AND public.current_reporter_id() IS NOT NULL
        AND name LIKE public.current_reporter_id()::text || '/%'
      )
    )
  );

COMMIT;
