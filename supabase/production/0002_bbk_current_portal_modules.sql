-- Production follow-up: reconcile the latest verified staging modules.
-- Depends on supabase/production/0001_bbk_editorial_production_baseline.sql.
-- Contains no staging fixtures, test identities, cleanup RPCs or data imports.
-- Apply only after the production preflight and reviewed backup/restore gate.
BEGIN;

-- Keep the homepage editor draft private while allowing anonymous readers to
-- fetch only the approved published layout.
ALTER TABLE public.editorial_homepage_layout
  ADD COLUMN IF NOT EXISTS published_payload jsonb NOT NULL DEFAULT '{"sections":[]}'::jsonb
  CHECK (jsonb_typeof(published_payload) = 'object');

GRANT SELECT (id, published_payload, updated_at)
  ON public.editorial_homepage_layout TO anon;
DROP POLICY IF EXISTS editorial_homepage_layout_public_read
  ON public.editorial_homepage_layout;
CREATE POLICY editorial_homepage_layout_public_read
  ON public.editorial_homepage_layout FOR SELECT TO anon USING (true);

-- Persistent reporter assignments. Journalists may read only their own
-- assignments; only active editors can create, reassign or administer them.
CREATE TABLE IF NOT EXISTS public.editorial_assignments (
  id text PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 120),
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS editorial_assignments_assigned_to_idx
  ON public.editorial_assignments (assigned_to, updated_at DESC);
CREATE INDEX IF NOT EXISTS editorial_assignments_created_at_idx
  ON public.editorial_assignments (created_at DESC);
ALTER TABLE public.editorial_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.editorial_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.editorial_assignments TO authenticated;
DROP POLICY IF EXISTS editorial_assignments_editor_select ON public.editorial_assignments;
CREATE POLICY editorial_assignments_editor_select ON public.editorial_assignments
  FOR SELECT TO authenticated
  USING (public.is_bbk_editor() OR (public.is_bbk_journalist() AND assigned_to = (SELECT auth.uid())));
DROP POLICY IF EXISTS editorial_assignments_editor_insert ON public.editorial_assignments;
CREATE POLICY editorial_assignments_editor_insert ON public.editorial_assignments
  FOR INSERT TO authenticated WITH CHECK (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_assignments_editor_update ON public.editorial_assignments;
CREATE POLICY editorial_assignments_editor_update ON public.editorial_assignments
  FOR UPDATE TO authenticated USING (public.is_bbk_editor()) WITH CHECK (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_assignments_editor_delete ON public.editorial_assignments;
CREATE POLICY editorial_assignments_editor_delete ON public.editorial_assignments
  FOR DELETE TO authenticated USING (public.is_bbk_editor());

-- Restricted analytics intake: anonymous visitors may insert only the four
-- supported event types and never track administrative or API paths.
CREATE TABLE IF NOT EXISTS public.editorial_analytics_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN ('page_view','article_view','share','outbound_click')),
  page_path text NOT NULL CHECK (length(page_path) BETWEEN 1 AND 500 AND left(page_path,1) = '/'),
  article_slug text CHECK (article_slug IS NULL OR length(article_slug) <= 180),
  session_id uuid NOT NULL,
  platform text CHECK (platform IS NULL OR length(platform) <= 40),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS editorial_analytics_events_created_at_idx
  ON public.editorial_analytics_events (created_at DESC);
CREATE INDEX IF NOT EXISTS editorial_analytics_events_article_idx
  ON public.editorial_analytics_events (article_slug, created_at DESC)
  WHERE article_slug IS NOT NULL;
ALTER TABLE public.editorial_analytics_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.editorial_analytics_events FROM PUBLIC, anon, authenticated;
GRANT INSERT ON TABLE public.editorial_analytics_events TO anon;
GRANT SELECT, INSERT ON TABLE public.editorial_analytics_events TO authenticated;
DROP POLICY IF EXISTS editorial_analytics_public_insert ON public.editorial_analytics_events;
CREATE POLICY editorial_analytics_public_insert ON public.editorial_analytics_events
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    event_type IN ('page_view','article_view','share','outbound_click')
    AND length(page_path) BETWEEN 1 AND 500
    AND left(page_path,1) = '/'
    AND page_path NOT LIKE '/admin%'
    AND page_path NOT LIKE '/api/%'
  );
DROP POLICY IF EXISTS editorial_analytics_editor_read ON public.editorial_analytics_events;
CREATE POLICY editorial_analytics_editor_read ON public.editorial_analytics_events
  FOR SELECT TO authenticated USING (public.is_bbk_editor());

-- Brand identity is split into private draft and reader-facing published JSON.
-- Anon can read only published_payload; editor policies protect draft_payload.
CREATE TABLE IF NOT EXISTS public.editorial_brand_settings (
  id text PRIMARY KEY CHECK (id = 'global'),
  draft_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(draft_payload) = 'object'),
  published_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(published_payload) = 'object'),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.editorial_brand_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.editorial_brand_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, published_payload, updated_at) ON public.editorial_brand_settings TO anon;
GRANT INSERT (id, draft_payload, published_payload, updated_by, updated_at)
  ON public.editorial_brand_settings TO authenticated;
GRANT UPDATE (draft_payload, published_payload, updated_by, updated_at)
  ON public.editorial_brand_settings TO authenticated;
GRANT SELECT (id, draft_payload, published_payload, updated_at)
  ON public.editorial_brand_settings TO authenticated;
-- PostgREST upsert uses ON CONFLICT DO UPDATE and requires table-level SELECT
-- and UPDATE privileges. RLS still confines these privileges to BBK editors.
GRANT SELECT ON TABLE public.editorial_brand_settings TO authenticated;
GRANT UPDATE ON TABLE public.editorial_brand_settings TO authenticated;
DROP POLICY IF EXISTS editorial_brand_editor_read ON public.editorial_brand_settings;
CREATE POLICY editorial_brand_editor_read ON public.editorial_brand_settings
  FOR SELECT TO authenticated USING (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_brand_editor_insert ON public.editorial_brand_settings;
CREATE POLICY editorial_brand_editor_insert ON public.editorial_brand_settings
  FOR INSERT TO authenticated WITH CHECK (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_brand_editor_update ON public.editorial_brand_settings;
CREATE POLICY editorial_brand_editor_update ON public.editorial_brand_settings
  FOR UPDATE TO authenticated USING (public.is_bbk_editor()) WITH CHECK (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_brand_public_read ON public.editorial_brand_settings;
CREATE POLICY editorial_brand_public_read ON public.editorial_brand_settings
  FOR SELECT TO anon USING (published_payload <> '{}'::jsonb);

-- Final homepage policy set is explicit; remove the older broad ALL policy.
REVOKE ALL ON TABLE public.editorial_homepage_layout FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, published_payload, updated_at) ON public.editorial_homepage_layout TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.editorial_homepage_layout TO authenticated;
DROP POLICY IF EXISTS editorial_homepage_layout_editor_read ON public.editorial_homepage_layout;
CREATE POLICY editorial_homepage_layout_editor_read
  ON public.editorial_homepage_layout FOR SELECT TO authenticated USING (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_homepage_layout_editor_write ON public.editorial_homepage_layout;
DROP POLICY IF EXISTS editorial_homepage_layout_editor_insert ON public.editorial_homepage_layout;
DROP POLICY IF EXISTS editorial_homepage_layout_editor_update ON public.editorial_homepage_layout;
DROP POLICY IF EXISTS editorial_homepage_layout_editor_delete ON public.editorial_homepage_layout;
CREATE POLICY editorial_homepage_layout_editor_insert ON public.editorial_homepage_layout
  FOR INSERT TO authenticated WITH CHECK (public.is_bbk_editor());
CREATE POLICY editorial_homepage_layout_editor_update ON public.editorial_homepage_layout
  FOR UPDATE TO authenticated USING (public.is_bbk_editor()) WITH CHECK (public.is_bbk_editor());
CREATE POLICY editorial_homepage_layout_editor_delete ON public.editorial_homepage_layout
  FOR DELETE TO authenticated USING (public.is_bbk_editor());

-- Community calendar: public readers can see published events only; editors
-- can create, amend, cancel and remove all records.
CREATE TABLE IF NOT EXISTS public.editorial_calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 180),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  location text NOT NULL DEFAULT '' CHECK (length(location) <= 240),
  category text NOT NULL DEFAULT 'berita-komuniti' CHECK (category ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at >= starts_at)
);
CREATE INDEX IF NOT EXISTS editorial_calendar_events_starts_idx
  ON public.editorial_calendar_events (starts_at ASC);
ALTER TABLE public.editorial_calendar_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.editorial_calendar_events FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, title, description, starts_at, ends_at, location, category, status)
  ON public.editorial_calendar_events TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.editorial_calendar_events TO authenticated;
DROP POLICY IF EXISTS editorial_calendar_public_read ON public.editorial_calendar_events;
CREATE POLICY editorial_calendar_public_read ON public.editorial_calendar_events
  FOR SELECT TO anon USING (status = 'published');
DROP POLICY IF EXISTS editorial_calendar_editor_read ON public.editorial_calendar_events;
CREATE POLICY editorial_calendar_editor_read ON public.editorial_calendar_events
  FOR SELECT TO authenticated USING (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_calendar_editor_insert ON public.editorial_calendar_events;
CREATE POLICY editorial_calendar_editor_insert ON public.editorial_calendar_events
  FOR INSERT TO authenticated WITH CHECK (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_calendar_editor_update ON public.editorial_calendar_events;
CREATE POLICY editorial_calendar_editor_update ON public.editorial_calendar_events
  FOR UPDATE TO authenticated USING (public.is_bbk_editor()) WITH CHECK (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_calendar_editor_delete ON public.editorial_calendar_events;
CREATE POLICY editorial_calendar_editor_delete ON public.editorial_calendar_events
  FOR DELETE TO authenticated USING (public.is_bbk_editor());

-- The editor inbox needs authenticated SELECT; its existing RLS policies still
-- restrict complaint content and correspondence to the two editor roles.
GRANT SELECT ON TABLE public.editorial_complaints, public.editorial_complaint_communications TO authenticated;

-- Server-only article inventory check used to distinguish an empty projection
-- during first-run onboarding from an intentionally empty public news view.
GRANT SELECT ON TABLE public.editorial_articles TO service_role;

-- A journalist may change only the workflow status of an assignment belonging
-- to that same signed-in journalist; SECURITY DEFINER is required by RLS.
CREATE OR REPLACE FUNCTION public.bbk_update_assigned_assignment(
  p_assignment_id text,
  p_status text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL OR NOT public.is_bbk_journalist() THEN
    RAISE EXCEPTION 'Active journalist required' USING ERRCODE = '42501';
  END IF;
  IF p_assignment_id IS NULL OR length(p_assignment_id) NOT BETWEEN 1 AND 120
     OR p_status IS NULL OR p_status NOT IN ('in_coverage','submitted') THEN
    RAISE EXCEPTION 'Invalid assignment update' USING ERRCODE = '22023';
  END IF;
  UPDATE public.editorial_assignments
     SET payload = pg_catalog.jsonb_set(payload, '{status}', pg_catalog.to_jsonb(p_status), true)
             || pg_catalog.jsonb_build_object('updatedAt', pg_catalog.clock_timestamp()),
         updated_at = pg_catalog.clock_timestamp()
   WHERE id = p_assignment_id AND assigned_to = v_user_id;
  RETURN FOUND;
END;
$function$;
ALTER FUNCTION public.bbk_update_assigned_assignment(text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.bbk_update_assigned_assignment(text,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bbk_update_assigned_assignment(text,text) TO authenticated;

-- Service role is used only by the trusted backend and release preflight.
-- Grant read access for schema verification; analytics intake also needs insert.
GRANT SELECT ON TABLE
  public.editorial_assignments,
  public.editorial_analytics_events,
  public.editorial_brand_settings,
  public.editorial_calendar_events
  TO service_role;
GRANT INSERT ON TABLE public.editorial_analytics_events TO service_role;

-- The install manifest is intentionally invisible to API roles. This
-- editor-only readiness RPC reveals only a boolean and never exposes the
-- internal manifest row or Storage ownership metadata.
CREATE OR REPLACE FUNCTION public.bbk_editorial_install_ready()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.editorial_install_manifest
    WHERE id = 'bbk_editorial_production_baseline'
  );
END;
$function$;
ALTER FUNCTION public.bbk_editorial_install_ready() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.bbk_editorial_install_ready()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bbk_editorial_install_ready() TO authenticated;

-- Supporting indexes for the foreign keys in the consolidated RBAC/outbox
-- baseline. All are additive and safe when an equivalent index is present.
CREATE INDEX IF NOT EXISTS editorial_auth_outbox_invitation_id_idx ON public.editorial_auth_outbox (invitation_id);
CREATE INDEX IF NOT EXISTS editorial_auth_outbox_user_id_idx ON public.editorial_auth_outbox (user_id);
CREATE INDEX IF NOT EXISTS editorial_homepage_layout_updated_by_idx ON public.editorial_homepage_layout (updated_by);
CREATE INDEX IF NOT EXISTS editorial_invitations_accepted_user_id_idx ON public.editorial_invitations (accepted_user_id);
CREATE INDEX IF NOT EXISTS editorial_invitations_created_by_idx ON public.editorial_invitations (created_by);
CREATE INDEX IF NOT EXISTS editorial_reviews_editor_user_id_idx ON public.editorial_reviews (editor_user_id);
CREATE INDEX IF NOT EXISTS editorial_role_audit_actor_user_id_idx ON public.editorial_role_audit (actor_user_id);
CREATE INDEX IF NOT EXISTS editorial_role_audit_invitation_id_idx ON public.editorial_role_audit (invitation_id);
CREATE INDEX IF NOT EXISTS editorial_role_audit_subject_user_id_idx ON public.editorial_role_audit (subject_user_id);
CREATE INDEX IF NOT EXISTS editorial_site_content_updated_by_idx ON public.editorial_site_content (updated_by);

COMMIT;
