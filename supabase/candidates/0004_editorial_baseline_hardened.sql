-- REVIEW CANDIDATE ONLY. Not in supabase/migrations/ and NOT executed.
-- Fresh, minimal BBK editorial baseline for the currently empty public schema.
-- Apply only after separate approval, independent SQL/RLS review, and Auth
-- signup/redirect configuration. The official account may be created before or
-- after schema setup; grant its verified UUID only after the table exists.
-- Never combine this with the legacy 0001/0002 candidate chain.

BEGIN;

CREATE TABLE public.editorial_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role = 'chief_editor'),
  granted_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE UNIQUE INDEX editorial_roles_single_chief_editor
  ON public.editorial_roles (role);

CREATE TABLE public.editorial_articles (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN (
    'draft','in_coverage','submitted','pending_review','revision','approved',
    'scheduled','published','archived','retracted'
  )),
  published_at timestamptz,
  payload jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(payload) = 'object'),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT editorial_articles_published_timestamp
    CHECK (status <> 'published' OR published_at IS NOT NULL),
  CONSTRAINT editorial_articles_payload_identity
    CHECK (payload->>'id' = id AND payload->>'slug' = slug)
);
CREATE INDEX editorial_articles_public_idx
  ON public.editorial_articles (published_at DESC)
  WHERE status = 'published' AND deleted_at IS NULL;

CREATE TABLE public.editorial_media (
  id text PRIMARY KEY,
  payload jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(payload) = 'object'),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.editorial_reviews (
  id text PRIMARY KEY,
  article_id text NOT NULL REFERENCES public.editorial_articles(id) ON DELETE RESTRICT,
  payload jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX editorial_reviews_article_idx
  ON public.editorial_reviews (article_id, created_at DESC);

ALTER TABLE public.editorial_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_reviews ENABLE ROW LEVEL SECURITY;

-- The live project's observed default ACLs are broader than desired for new
-- public objects. Revoke explicitly on every created object before granting.
REVOKE ALL PRIVILEGES ON TABLE
  public.editorial_roles, public.editorial_articles,
  public.editorial_media, public.editorial_reviews
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.is_bbk_chief_editor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT pg_catalog.lower(pg_catalog.btrim(COALESCE(auth.jwt() ->> 'email', ''))) = 'krtbukitkepayang@gmail.com'
     AND EXISTS (
       SELECT 1
       FROM public.editorial_roles AS r
       WHERE r.user_id = auth.uid()
         AND r.role = 'chief_editor'
     );
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.is_bbk_chief_editor()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_bbk_chief_editor() TO authenticated;

GRANT SELECT ON public.editorial_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.editorial_articles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.editorial_media TO authenticated;
GRANT SELECT, INSERT ON public.editorial_reviews TO authenticated;

CREATE POLICY editorial_roles_self_read
  ON public.editorial_roles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND public.is_bbk_chief_editor());
CREATE POLICY editorial_articles_chief_editor
  ON public.editorial_articles FOR ALL TO authenticated
  USING (public.is_bbk_chief_editor())
  WITH CHECK (public.is_bbk_chief_editor());
CREATE POLICY editorial_media_chief_editor
  ON public.editorial_media FOR ALL TO authenticated
  USING (public.is_bbk_chief_editor())
  WITH CHECK (public.is_bbk_chief_editor());
CREATE POLICY editorial_reviews_chief_editor_insert
  ON public.editorial_reviews FOR INSERT TO authenticated
  WITH CHECK (public.is_bbk_chief_editor());
CREATE POLICY editorial_reviews_chief_editor_read
  ON public.editorial_reviews FOR SELECT TO authenticated
  USING (public.is_bbk_chief_editor());

-- Public projection uses an allow-list. New/unknown fields in the editorial
-- JSON payload are not exposed by default. In particular, there is no demo
-- flag, assignment/reporter UUID, review note, editor flag, or soft-delete data.
CREATE VIEW public.public_editorial_articles
  WITH (security_barrier = true)
AS
SELECT a.id, a.slug, a.published_at,
       COALESCE((
         SELECT pg_catalog.jsonb_object_agg(kv.key, kv.value)
         FROM pg_catalog.jsonb_each(a.payload) AS kv(key, value)
         WHERE kv.key = ANY (ARRAY[
           'title','summary','body','category','bureauId','reporterName',
           'heroImage','imageCredit','imageSourceUrl','additionalImages',
           'coverageDate','createdAt','updatedAt','sources','correctionNote',
           'correctedAt','editorPick','lead','specialReport','photoStory',
           'sponsored','videoUrl','quote','recordDate','recordKind',
           'recordMeta','imageCaptions'
         ])
       ), '{}'::jsonb)
       || pg_catalog.jsonb_build_object(
         'id', a.id, 'slug', a.slug, 'status', a.status,
         'publishedAt', a.published_at
       ) AS payload
FROM public.editorial_articles AS a
WHERE a.status = 'published'
  AND a.published_at IS NOT NULL
  AND a.published_at <= pg_catalog.now()
  AND a.deleted_at IS NULL;
ALTER VIEW public.public_editorial_articles OWNER TO postgres;
REVOKE ALL PRIVILEGES ON TABLE public.public_editorial_articles
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.public_editorial_articles TO anon, authenticated;

-- No RPC/bootstrap routine and no public account creation. After Auth has been
-- configured with signup disabled, create/confirm the one official user,
-- independently verify its UUID and email, then grant the role using the
-- trusted Supabase SQL console. The unique index allows only one chief editor.
-- Example (operator must verify the one row before running):
-- INSERT INTO public.editorial_roles (user_id, role)
-- SELECT id, 'chief_editor'
-- FROM auth.users
-- WHERE lower(email) = 'krtbukitkepayang@gmail.com'
--   AND email_confirmed_at IS NOT NULL;

COMMIT;
