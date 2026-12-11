-- REVIEW CANDIDATE ONLY. Keep outside supabase/migrations/ until release approval.
-- Fresh baseline for the currently empty BBK public schema; never combine with
-- the incompatible legacy 0001/0002 chain. Not executed on production.
-- Requires the isolated PGlite rehearsal, exact SQL review, and read-only
-- production preflight. Staging is optional; direct production is only allowed
-- after the approved backup, hash, security, and release gates all pass.
-- Grant a role only after verifying the one confirmed official account through
-- a trusted operator process.

BEGIN;

-- Public API roles need schema lookup for the explicitly granted views/RPCs,
-- but must never create objects that bypass this reviewed baseline.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Never adopt an existing object in Storage. The rollback is allowed to remove
-- only the bucket this baseline created itself.
DO $bucket_preflight$
BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'newsroom-media') THEN
    RAISE EXCEPTION 'newsroom-media bucket already exists; stop and inspect ownership';
  END IF;
  -- Storage policies are permissive by default and combine with OR. Refuse an
  -- unknown policy baseline rather than let a pre-existing policy widen access
  -- to the new public bucket or weaken the Chief Editor write boundary.
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'storage.objects'::regclass
  ) THEN
    RAISE EXCEPTION 'Existing storage.objects policies found; inspect before BBK Storage policy setup';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_class
    WHERE oid = 'storage.objects'::regclass AND relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'Storage RLS is not enabled; stop and enable it through the Supabase Storage platform';
  END IF;
  IF NOT pg_catalog.has_table_privilege('anon', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'INSERT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'UPDATE')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'DELETE')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'INSERT')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'UPDATE')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'DELETE') THEN
    RAISE EXCEPTION 'Required Storage API grants are missing; do not alter platform-owned ACLs from this migration';
  END IF;
END;
$bucket_preflight$;

CREATE TABLE public.editorial_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role = 'chief_editor'),
  granted_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE UNIQUE INDEX editorial_roles_single_chief_editor
  ON public.editorial_roles (role);

CREATE TABLE public.editorial_categories (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(name)) BETWEEN 1 AND 100),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  bureau_id text,
  description text NOT NULL DEFAULT '' CHECK (pg_catalog.length(description) <= 300),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 10000),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
INSERT INTO public.editorial_categories (id, name, slug, bureau_id, description, sort_order) VALUES
  ('community','Berita Komuniti','berita-komuniti',NULL,'Berita, rekod dan isu setempat Taman Bukit Kepayang.',10),
  ('economy','Ekonomi','ekonomi','economy','Usahawan, peluang perniagaan dan ekonomi tempatan.',20),
  ('health','Kesihatan & Alam Sekitar','kesihatan-alam-sekitar','health','Kesihatan masyarakat dan alam sekitar.',30),
  ('culture','Kebudayaan & Sosial','kebudayaan-sosial','culture','Perayaan, seni, warisan dan hubungan masyarakat.',40),
  ('education','Pendidikan','pendidikan','education','Pendidikan, program ilmu dan pembangunan belia.',50),
  ('welfare','Kebajikan','kebajikan','welfare','Bantuan dan program kesejahteraan masyarakat.',60),
  ('security','Keselamatan','keselamatan','security','Keselamatan kejiranan dan maklumat awam.',70),
  ('sports','Sukan & Rekreasi','sukan-rekreasi','sports','Sukan dan rekreasi penduduk.',80),
  ('religion','Agama','agama','religion','Aktiviti surau, masjid dan program keagamaan.',90),
  ('development','Pembangunan','pembangunan',NULL,'Projek, infrastruktur dan kemudahan awam.',100),
  ('voices','Suara Penduduk','suara-penduduk',NULL,'Pandangan dan isu kepentingan bersama.',110);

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
  editor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  payload jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT editorial_reviews_payload_identity
    CHECK (payload->>'id' = id AND payload->>'articleId' = article_id)
);
CREATE INDEX editorial_reviews_article_idx
  ON public.editorial_reviews (article_id, created_at DESC);

-- One document holds the small, global publication settings and announcements.
-- Category taxonomy is independently persisted and can be managed by the editor.
CREATE TABLE public.editorial_site_content (
  id text PRIMARY KEY CHECK (id = 'global'),
  payload jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(payload) = 'object'),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
INSERT INTO public.editorial_site_content (id, payload)
VALUES ('global', pg_catalog.jsonb_build_object(
  'settings', pg_catalog.jsonb_build_object(
    'editorName', 'Ketua Editor',
    'organizationVerified', false,
    'facebookUrl', 'https://www.facebook.com/krttbk',
    'instagramUrl', '',
    'whatsappUrl', '',
    'contactEmail', 'krtbukitkepayang@gmail.com'
  ),
  'announcements', '[]'::jsonb
));

-- Internal ownership record lets rollback prove that the bucket it would drop
-- is the same bucket created by this exact baseline, not a later replacement.
CREATE TABLE public.editorial_install_manifest (
  id text PRIMARY KEY CHECK (id = '0004_editorial_baseline_hardened'),
  storage_bucket_created_at timestamptz NOT NULL
);

ALTER TABLE public.editorial_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_site_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_install_manifest ENABLE ROW LEVEL SECURITY;

-- The live project's observed default ACLs grant API roles broad rights on
-- postgres-created objects. Revoke on every object before applying least grants.
REVOKE ALL PRIVILEGES ON TABLE
  public.editorial_roles, public.editorial_categories, public.editorial_articles,
  public.editorial_media, public.editorial_reviews, public.editorial_site_content,
  public.editorial_install_manifest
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
       JOIN auth.users AS u ON u.id = r.user_id
       WHERE r.user_id = auth.uid()
         AND r.role = 'chief_editor'
         AND u.email_confirmed_at IS NOT NULL
         AND pg_catalog.lower(pg_catalog.btrim(u.email)) = 'krtbukitkepayang@gmail.com'
     );
$function$;
ALTER FUNCTION public.is_bbk_chief_editor() OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.is_bbk_chief_editor()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_bbk_chief_editor() TO authenticated;

CREATE FUNCTION public.save_editorial_category(p_category jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_id text;
  v_name text;
  v_slug text;
  v_bureau_id text;
  v_description text;
  v_active boolean := true;
  v_sort_order integer := 0;
  v_old_slug text;
  v_saved public.editorial_categories%ROWTYPE;
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_category) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Kategori mesti objek JSON' USING ERRCODE = '22023';
  END IF;
  v_id := NULLIF(pg_catalog.btrim(p_category->>'id'), '');
  v_name := NULLIF(pg_catalog.btrim(p_category->>'name'), '');
  v_slug := NULLIF(pg_catalog.btrim(p_category->>'slug'), '');
  v_bureau_id := NULLIF(pg_catalog.btrim(p_category->>'bureauId'), '');
  v_description := COALESCE(p_category->>'description', '');
  IF v_id IS NULL OR v_id !~ '^[A-Za-z0-9_-]{1,120}$'
     OR v_name IS NULL OR pg_catalog.length(v_name) > 100
     OR v_slug IS NULL OR pg_catalog.length(v_slug) > 80 OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR pg_catalog.length(v_description) > 300
     OR (p_category ? 'active' AND pg_catalog.jsonb_typeof(p_category->'active') <> 'boolean')
     OR (p_category ? 'sortOrder' AND pg_catalog.jsonb_typeof(p_category->'sortOrder') <> 'number') THEN
    RAISE EXCEPTION 'Maklumat kategori tidak sah' USING ERRCODE = '22023';
  END IF;
  IF p_category ? 'active' THEN v_active := (p_category->>'active')::boolean; END IF;
  IF p_category ? 'sortOrder' THEN v_sort_order := (p_category->>'sortOrder')::integer; END IF;
  IF v_sort_order < 0 OR v_sort_order > 10000 THEN
    RAISE EXCEPTION 'Susunan kategori di luar julat' USING ERRCODE = '22023';
  END IF;

  -- Serialize all category mutations before reading active-category invariants.
  -- The xact lock is held until commit/rollback, including concurrent sessions.
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 4);

  SELECT c.slug INTO v_old_slug FROM public.editorial_categories AS c WHERE c.id = v_id;
  IF FOUND AND v_old_slug <> v_slug AND EXISTS (
    SELECT 1 FROM public.editorial_articles AS a
    WHERE a.payload->>'category' = v_old_slug AND a.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Slug kategori tidak boleh diubah selagi artikel menggunakannya' USING ERRCODE = '55000';
  END IF;
  IF NOT v_active
     AND EXISTS (SELECT 1 FROM public.editorial_categories WHERE id = v_id AND active IS TRUE)
     AND (SELECT pg_catalog.count(*) FROM public.editorial_categories WHERE active IS TRUE) <= 1 THEN
    RAISE EXCEPTION 'Sekurang-kurangnya satu kategori mesti kekal aktif' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.editorial_categories (id, name, slug, bureau_id, description, active, sort_order)
  VALUES (v_id, v_name, v_slug, v_bureau_id, v_description, v_active, v_sort_order)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name, slug = EXCLUDED.slug, bureau_id = EXCLUDED.bureau_id,
    description = EXCLUDED.description, active = EXCLUDED.active,
    sort_order = EXCLUDED.sort_order, updated_at = pg_catalog.now()
  RETURNING * INTO v_saved;
  RETURN pg_catalog.to_jsonb(v_saved);
END;
$function$;
ALTER FUNCTION public.save_editorial_category(jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.save_editorial_category(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_editorial_category(jsonb) TO authenticated;

CREATE FUNCTION public.deactivate_editorial_category(p_category_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_saved public.editorial_categories%ROWTYPE;
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(pg_catalog.btrim(p_category_id), '') IS NULL OR pg_catalog.length(p_category_id) > 120 THEN
    RAISE EXCEPTION 'ID kategori tidak sah' USING ERRCODE = '22023';
  END IF;
  -- Use the same transaction-scoped lock as save_editorial_category so the
  -- last-active-category check cannot race with another category mutation.
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 4);
  IF (SELECT pg_catalog.count(*) FROM public.editorial_categories WHERE active IS TRUE) <= 1
     AND EXISTS (SELECT 1 FROM public.editorial_categories WHERE id = p_category_id AND active IS TRUE) THEN
    RAISE EXCEPTION 'Sekurang-kurangnya satu kategori mesti kekal aktif' USING ERRCODE = '55000';
  END IF;
  UPDATE public.editorial_categories
     SET active = false, updated_at = pg_catalog.now()
   WHERE id = p_category_id
   RETURNING * INTO v_saved;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN pg_catalog.to_jsonb(v_saved);
END;
$function$;
ALTER FUNCTION public.deactivate_editorial_category(text) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.deactivate_editorial_category(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.deactivate_editorial_category(text) TO authenticated;

-- Atomic article + audit write. SECURITY DEFINER is intentionally necessary:
-- authenticated has no direct article/review INSERT or UPDATE grant. This
-- function independently checks verified JWT email + role, validates both
-- payloads, uses fully-qualified relations and a fixed search_path. Any error
-- (including a failed review INSERT) aborts this whole PostgreSQL statement.
CREATE FUNCTION public.save_editorial_change(p_article jsonb, p_review jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_id text;
  v_slug text;
  v_status text;
  v_published_at timestamptz;
  v_created_at timestamptz;
  v_review_action text;
  v_review_note text;
  v_review_payload jsonb;
  v_saved_payload jsonb;
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_article) IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(p_review) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Artikel dan semakan mesti objek JSON' USING ERRCODE = '22023';
  END IF;

  v_id := NULLIF(pg_catalog.btrim(p_article->>'id'), '');
  v_slug := NULLIF(pg_catalog.btrim(p_article->>'slug'), '');
  v_status := p_article->>'status';
  IF v_id IS NULL OR v_slug IS NULL OR NULLIF(pg_catalog.btrim(p_article->>'title'), '') IS NULL
     OR pg_catalog.length(v_id) > 120 OR v_id !~ '^[A-Za-z0-9_-]+$'
     OR pg_catalog.length(p_article->>'title') > 180
     OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR p_article->>'id' IS DISTINCT FROM v_id
     OR p_article->>'slug' IS DISTINCT FROM v_slug THEN
    RAISE EXCEPTION 'Identiti artikel tidak sah' USING ERRCODE = '22023';
  END IF;
  IF v_status IS NULL OR v_status NOT IN (
    'draft','in_coverage','submitted','pending_review','revision','approved',
    'scheduled','published','archived','retracted'
  ) THEN
    RAISE EXCEPTION 'Status artikel tidak sah' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.editorial_categories AS c
    WHERE c.slug = p_article->>'category'
      AND (c.active IS TRUE OR EXISTS (
        SELECT 1 FROM public.editorial_articles AS existing
        WHERE existing.id = v_id AND existing.payload->>'category' = c.slug
          AND existing.deleted_at IS NULL
      ))
  ) THEN
    RAISE EXCEPTION 'Kategori artikel tidak aktif atau tidak wujud' USING ERRCODE = '22023';
  END IF;
  IF p_review->>'articleId' IS DISTINCT FROM v_id
     OR NULLIF(pg_catalog.btrim(p_review->>'id'), '') IS NULL
     OR pg_catalog.length(p_review->>'id') > 120
     OR (p_review->>'id') !~ '^[A-Za-z0-9_-]+$' THEN
    RAISE EXCEPTION 'Semakan tidak sepadan dengan artikel' USING ERRCODE = '22023';
  END IF;
  v_review_action := p_review->>'action';
  v_review_note := NULLIF(pg_catalog.btrim(p_review->>'note'), '');
  IF v_review_action IS NULL OR v_review_action NOT IN (
    'submitted','edited','revision_requested','approved','rejected',
    'published','scheduled','archived','retracted','corrected'
  ) OR v_review_note IS NULL THEN
    RAISE EXCEPTION 'Tindakan atau nota semakan tidak sah' USING ERRCODE = '22023';
  END IF;

  v_published_at := NULLIF(p_article->>'publishedAt', '')::timestamptz;
  IF v_status = 'published' THEN
    v_published_at := COALESCE(v_published_at, v_now);
  END IF;
  v_created_at := COALESCE(NULLIF(p_article->>'createdAt', '')::timestamptz, v_now);
  v_saved_payload := p_article || pg_catalog.jsonb_build_object(
    'id', v_id,
    'slug', v_slug,
    'status', v_status,
    'updatedAt', v_now,
    'publishedAt', v_published_at
  );
  v_review_payload := pg_catalog.jsonb_build_object(
    'id', p_review->>'id',
    'articleId', v_id,
    'editorName', 'Ketua Editor',
    'action', v_review_action,
    'note', v_review_note,
    'createdAt', v_now
  );

  INSERT INTO public.editorial_articles
    (id, slug, status, published_at, payload, deleted_at, created_at, updated_at)
  VALUES
    (v_id, v_slug, v_status, v_published_at, v_saved_payload, NULL, v_created_at, v_now)
  ON CONFLICT (id) DO UPDATE SET
    slug = EXCLUDED.slug,
    status = EXCLUDED.status,
    published_at = EXCLUDED.published_at,
    payload = EXCLUDED.payload,
    deleted_at = NULL,
    updated_at = EXCLUDED.updated_at
  WHERE public.editorial_articles.deleted_at IS NULL
  RETURNING payload INTO v_saved_payload;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Artikel diarkibkan tidak boleh dibuka semula melalui simpanan biasa' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.editorial_reviews (id, article_id, editor_user_id, payload, created_at)
  VALUES (p_review->>'id', v_id, auth.uid(), v_review_payload, v_now);

  RETURN v_saved_payload;
END;
$function$;
ALTER FUNCTION public.save_editorial_change(jsonb, jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.save_editorial_change(jsonb, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_editorial_change(jsonb, jsonb) TO authenticated;

-- Soft-delete preserves the article and review trail while immediately
-- removing the article from both editor/public normal reads.
CREATE FUNCTION public.delete_editorial_article(p_article_id text, p_note text)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_article public.editorial_articles%ROWTYPE;
  v_review_id text := pg_catalog.gen_random_uuid()::text;
  v_note text := NULLIF(pg_catalog.btrim(p_note), '');
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(pg_catalog.btrim(p_article_id), '') IS NULL OR v_note IS NULL
     OR pg_catalog.length(v_note) > 1000 OR pg_catalog.length(p_article_id) > 120
     OR p_article_id !~ '^[A-Za-z0-9_-]+$' THEN
    RAISE EXCEPTION 'ID artikel dan alasan pemadaman diperlukan' USING ERRCODE = '22023';
  END IF;
  UPDATE public.editorial_articles AS a
     SET deleted_at = v_now,
         status = 'archived',
         updated_at = v_now,
         payload = a.payload || pg_catalog.jsonb_build_object(
           'status', 'archived', 'updatedAt', v_now, 'lead', false, 'editorPick', false
         )
   WHERE a.id = p_article_id AND a.deleted_at IS NULL
   RETURNING a.* INTO v_article;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Artikel tidak ditemui atau sudah dipadam' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.editorial_reviews (id, article_id, editor_user_id, payload, created_at)
  VALUES (v_review_id, v_article.id, auth.uid(), pg_catalog.jsonb_build_object(
    'id', v_review_id, 'articleId', v_article.id,
    'editorName', 'Ketua Editor', 'action', 'deleted', 'note', v_note, 'createdAt', v_now
  ), v_now);
  RETURN true;
END;
$function$;
ALTER FUNCTION public.delete_editorial_article(text, text) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.delete_editorial_article(text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_editorial_article(text, text) TO authenticated;

CREATE FUNCTION public.save_editorial_site_content(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_saved jsonb;
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(p_payload->'settings') IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(p_payload->'announcements') IS DISTINCT FROM 'array'
     OR pg_catalog.octet_length(p_payload::text) > 262144 THEN
    RAISE EXCEPTION 'Kandungan laman tidak sah atau melebihi 256 KiB' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(p_payload) AS k WHERE k <> ALL (ARRAY['settings','announcements']))
     OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(p_payload->'settings') AS k WHERE k <> ALL (ARRAY[
       'editorName','organizationVerified','facebookUrl','instagramUrl','whatsappUrl','contactEmail'
     ])) THEN
    RAISE EXCEPTION 'Kunci tetapan tidak dibenarkan' USING ERRCODE = '22023';
  END IF;
  IF p_payload #> '{settings,organizationVerified}' IS DISTINCT FROM
     (SELECT payload #> '{settings,organizationVerified}' FROM public.editorial_site_content WHERE id = 'global') THEN
    RAISE EXCEPTION 'Pengesahan organisasi dikawal melalui prosedur operator, bukan editor portal' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_payload->'settings'->'editorName') IS DISTINCT FROM 'string'
     OR pg_catalog.length(p_payload->'settings'->>'editorName') > 120
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'organizationVerified') IS DISTINCT FROM 'boolean'
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'facebookUrl') IS DISTINCT FROM 'string'
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'instagramUrl') IS DISTINCT FROM 'string'
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'whatsappUrl') IS DISTINCT FROM 'string'
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'contactEmail') IS DISTINCT FROM 'string'
     OR pg_catalog.length(p_payload->'settings'->>'facebookUrl') > 500
     OR pg_catalog.length(p_payload->'settings'->>'instagramUrl') > 500
     OR pg_catalog.length(p_payload->'settings'->>'whatsappUrl') > 500
     OR pg_catalog.length(p_payload->'settings'->>'contactEmail') > 254
     OR ((p_payload->'settings'->>'facebookUrl') <> '' AND (p_payload->'settings'->>'facebookUrl') !~ '^https://')
     OR ((p_payload->'settings'->>'instagramUrl') <> '' AND (p_payload->'settings'->>'instagramUrl') !~ '^https://')
     OR ((p_payload->'settings'->>'whatsappUrl') <> '' AND (p_payload->'settings'->>'whatsappUrl') !~ '^https://') THEN
    RAISE EXCEPTION 'Tetapan laman tidak sah' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_payload->'announcements') AS a(value)
    WHERE pg_catalog.jsonb_typeof(a.value) IS DISTINCT FROM 'object'
       OR NULLIF(pg_catalog.btrim(a.value->>'id'), '') IS NULL
       OR NULLIF(pg_catalog.btrim(a.value->>'text'), '') IS NULL
       OR pg_catalog.length(a.value->>'text') > 500
       OR a.value->>'priority' IS NULL
       OR a.value->>'priority' NOT IN ('important','urgent')
       OR pg_catalog.jsonb_typeof(a.value->'active') IS DISTINCT FROM 'boolean'
       OR pg_catalog.jsonb_typeof(a.value->'createdAt') IS DISTINCT FROM 'string'
       OR (a.value ? 'articleSlug' AND a.value->>'articleSlug' IS NOT NULL AND (a.value->>'articleSlug') !~ '^[a-z0-9]+(-[a-z0-9]+)*$')
       OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(a.value) AS k WHERE k <> ALL (ARRAY['id','text','articleSlug','active','priority','createdAt']))
  ) OR (
    SELECT pg_catalog.count(*) <> pg_catalog.count(DISTINCT a.value->>'id')
    FROM pg_catalog.jsonb_array_elements(p_payload->'announcements') AS a(value)
  ) THEN
    RAISE EXCEPTION 'Senarai pengumuman tidak sah' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.editorial_site_content(id, payload, updated_by, updated_at)
  VALUES ('global', p_payload, auth.uid(), v_now)
  ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
  RETURNING payload INTO v_saved;
  RETURN v_saved;
END;
$function$;
ALTER FUNCTION public.save_editorial_site_content(jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.save_editorial_site_content(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_editorial_site_content(jsonb) TO authenticated;

GRANT SELECT ON public.editorial_categories TO authenticated;
CREATE POLICY editorial_categories_chief_editor_read
  ON public.editorial_categories FOR SELECT TO authenticated
  USING (public.is_bbk_chief_editor());

CREATE VIEW public.public_editorial_categories WITH (security_barrier = true) AS
SELECT id, name, slug, bureau_id, description, active, sort_order
FROM public.editorial_categories
WHERE active IS TRUE;
ALTER VIEW public.public_editorial_categories OWNER TO postgres;
REVOKE ALL PRIVILEGES ON TABLE public.public_editorial_categories
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.public_editorial_categories TO anon, authenticated;

GRANT SELECT ON public.editorial_site_content TO authenticated;
CREATE POLICY editorial_site_content_chief_editor_read
  ON public.editorial_site_content FOR SELECT TO authenticated
  USING (public.is_bbk_chief_editor());

-- Public site content exposes publication settings and active announcements only.
CREATE VIEW public.public_site_content WITH (security_barrier = true) AS
SELECT pg_catalog.jsonb_build_object(
  'settings', pg_catalog.jsonb_build_object(
    'editorName', c.payload #> '{settings,editorName}',
    'organizationVerified', c.payload #> '{settings,organizationVerified}',
    'facebookUrl', c.payload #> '{settings,facebookUrl}',
    'instagramUrl', c.payload #> '{settings,instagramUrl}',
    'whatsappUrl', c.payload #> '{settings,whatsappUrl}',
    'contactEmail', c.payload #> '{settings,contactEmail}'
  ),
  'announcements', COALESCE((
    SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', a.value->'id', 'text', a.value->'text', 'articleSlug', a.value->'articleSlug',
      'active', a.value->'active', 'priority', a.value->'priority', 'createdAt', a.value->'createdAt'
    ) ORDER BY a.value->>'createdAt' DESC)
    FROM pg_catalog.jsonb_array_elements(c.payload->'announcements') AS a(value)
    WHERE a.value->'active' = 'true'::jsonb
  ), '[]'::jsonb)
) AS payload
FROM public.editorial_site_content AS c
WHERE c.id = 'global';
ALTER VIEW public.public_site_content OWNER TO postgres;
REVOKE ALL PRIVILEGES ON TABLE public.public_site_content FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.public_site_content TO anon, authenticated;

GRANT SELECT ON public.editorial_roles TO authenticated;
GRANT SELECT ON public.editorial_articles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.editorial_media TO authenticated;
GRANT SELECT ON public.editorial_reviews TO authenticated;

CREATE POLICY editorial_roles_self_read
  ON public.editorial_roles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND public.is_bbk_chief_editor());
CREATE POLICY editorial_articles_chief_editor_read
  ON public.editorial_articles FOR SELECT TO authenticated
  USING (public.is_bbk_chief_editor());
CREATE POLICY editorial_media_chief_editor
  ON public.editorial_media FOR ALL TO authenticated
  USING (public.is_bbk_chief_editor())
  WITH CHECK (public.is_bbk_chief_editor());
CREATE POLICY editorial_reviews_chief_editor_read
  ON public.editorial_reviews FOR SELECT TO authenticated
  USING (public.is_bbk_chief_editor());

-- Explicit public projection. Internal interview/source notes (`sources`),
-- raw source-image URL (`imageSourceUrl`), reporter/assignment data and editor
-- workflow fields are never public. `recordMeta` is recursively allow-listed:
-- only jenis/tarikh/masa/tempat/penganjur may be exposed. The public article
-- attribution is the separately reviewed `publicSources` field.
CREATE VIEW public.public_editorial_articles
  WITH (security_barrier = true)
AS
SELECT a.id, a.slug, a.published_at,
       COALESCE((
         SELECT pg_catalog.jsonb_object_agg(kv.key, kv.value)
         FROM pg_catalog.jsonb_each(a.payload) AS kv(key, value)
         WHERE kv.key = ANY (ARRAY[
           'title','summary','body','category','bureauId',
           'imageCredit','coverageDate','createdAt','updatedAt',
           'correctionNote','correctedAt','contentLabel',
           'videoUrl','recordDate','recordKind'
         ])
       ), '{}'::jsonb)
       -- These fields accept nested JSON at write time, so project them with
       -- type checks and per-field allowlists rather than copying raw values.
       || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
         'heroImage', CASE
           WHEN pg_catalog.jsonb_typeof(a.payload->'heroImage') = 'string'
           THEN a.payload->'heroImage' END,
         'additionalImages', CASE
           WHEN pg_catalog.jsonb_typeof(a.payload->'additionalImages') = 'array' THEN COALESCE((
             SELECT pg_catalog.jsonb_agg(img.value ORDER BY img.ordinality)
             FROM pg_catalog.jsonb_array_elements(a.payload->'additionalImages') WITH ORDINALITY AS img(value, ordinality)
             WHERE pg_catalog.jsonb_typeof(img.value) = 'string'
           ), '[]'::jsonb) END,
         'publicSources', CASE
           WHEN pg_catalog.jsonb_typeof(a.payload->'publicSources') = 'string'
           THEN a.payload->'publicSources' END,
         'imageCaptions', CASE
           WHEN pg_catalog.jsonb_typeof(a.payload->'imageCaptions') = 'array' THEN COALESCE((
             SELECT pg_catalog.jsonb_agg(caption.value ORDER BY caption.ordinality)
             FROM pg_catalog.jsonb_array_elements(a.payload->'imageCaptions') WITH ORDINALITY AS caption(value, ordinality)
             WHERE pg_catalog.jsonb_typeof(caption.value) = 'string'
           ), '[]'::jsonb) END,
         'quote', CASE
           WHEN pg_catalog.jsonb_typeof(a.payload->'quote') = 'object' THEN NULLIF(
             pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
               'text', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{quote,text}') = 'string' THEN a.payload #> '{quote,text}' END,
               'speaker', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{quote,speaker}') = 'string' THEN a.payload #> '{quote,speaker}' END,
               'designation', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{quote,designation}') = 'string' THEN a.payload #> '{quote,designation}' END
             )), '{}'::jsonb)
         END
       ))
       || CASE
         WHEN pg_catalog.jsonb_typeof(a.payload->'recordMeta') = 'object' THEN
           CASE
             WHEN pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
               'jenis', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,jenis}') = 'string' THEN a.payload #> '{recordMeta,jenis}' END,
               'tarikh', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,tarikh}') = 'string' THEN a.payload #> '{recordMeta,tarikh}' END,
               'masa', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,masa}') = 'string' THEN a.payload #> '{recordMeta,masa}' END,
               'tempat', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,tempat}') = 'string' THEN a.payload #> '{recordMeta,tempat}' END,
               'penganjur', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,penganjur}') = 'string' THEN a.payload #> '{recordMeta,penganjur}' END
             )) <> '{}'::jsonb THEN pg_catalog.jsonb_build_object('recordMeta', pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
               'jenis', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,jenis}') = 'string' THEN a.payload #> '{recordMeta,jenis}' END,
               'tarikh', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,tarikh}') = 'string' THEN a.payload #> '{recordMeta,tarikh}' END,
               'masa', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,masa}') = 'string' THEN a.payload #> '{recordMeta,masa}' END,
               'tempat', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,tempat}') = 'string' THEN a.payload #> '{recordMeta,tempat}' END,
               'penganjur', CASE WHEN pg_catalog.jsonb_typeof(a.payload #> '{recordMeta,penganjur}') = 'string' THEN a.payload #> '{recordMeta,penganjur}' END
             ))) ELSE '{}'::jsonb END
         ELSE '{}'::jsonb
       END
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

-- storage.objects is owned by Supabase's supabase_storage_admin role.
-- The project migration role cannot revoke that owner's grants or create its
-- policies. Do not mutate platform-owned ACLs here: anon may retain SQL DML
-- grants, but RLS is enabled and policy absence is default-deny. The supported
-- Supabase Dashboard > Storage > Policies UI must install these exact policies
-- after this migration creates public.is_bbk_chief_editor() and the bucket
-- (do not run CREATE POLICY as postgres):
--   newsroom_media_public_read: SELECT TO anon, authenticated;
--     USING (bucket_id = 'newsroom-media')
--   newsroom_media_chief_editor_insert: INSERT TO authenticated;
--     WITH CHECK (bucket_id = 'newsroom-media' AND public.is_bbk_chief_editor())
--   newsroom_media_chief_editor_update: UPDATE TO authenticated;
--     USING and WITH CHECK both use the same bucket_id AND Chief Editor predicate
--   newsroom_media_chief_editor_delete: DELETE TO authenticated;
--     USING the same bucket_id AND Chief Editor predicate
-- Until that platform step, RLS denies all object writes (including anon).
DO $storage_platform_preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_class
    WHERE oid = 'storage.objects'::regclass AND relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'Storage RLS is not enabled; stop and use the Supabase Storage platform controls';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'storage.objects'::regclass
  ) THEN
    RAISE EXCEPTION 'Storage policies changed during installation; stop and inspect platform policy state';
  END IF;
  IF NOT pg_catalog.has_table_privilege('anon', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'INSERT')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'UPDATE')
     OR NOT pg_catalog.has_table_privilege('authenticated', 'storage.objects', 'DELETE')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'INSERT')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'UPDATE')
     OR NOT pg_catalog.has_table_privilege('service_role', 'storage.objects', 'DELETE') THEN
    RAISE EXCEPTION 'Required Storage API grants changed; migration refuses to rewrite platform ACLs';
  END IF;
END;
$storage_platform_preflight$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('newsroom-media', 'newsroom-media', true, 10485760, ARRAY['image/jpeg','image/png','image/webp','image/gif']);
DO $storage_preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
     WHERE id = 'newsroom-media' AND public IS TRUE
       AND file_size_limit = 10485760
       AND allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[]
  ) THEN
    RAISE EXCEPTION 'Existing newsroom-media bucket conflicts with required reviewed policy';
  END IF;
END;
$storage_preflight$;
-- The Storage Policies dashboard creates these four policies under the
-- platform-owned table role after this transaction. Record only the bucket that
-- this migration created; platform-managed policy catalog objects are not
-- claimed as migration-owned and cannot be safely dropped by this SQL role.
INSERT INTO public.editorial_install_manifest (id, storage_bucket_created_at)
SELECT '0004_editorial_baseline_hardened', b.created_at
FROM storage.buckets AS b
WHERE b.id = 'newsroom-media';

COMMIT;
