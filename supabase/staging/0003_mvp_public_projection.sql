-- Narrow MVP hardening migration for the already-installed staging 0001/0002 schema.
-- Does NOT apply the Phase 2/RBAC 0003 draft. Public API views become SECURITY INVOKER
-- over sanitized, non-exposed projection tables. SECURITY DEFINER trigger handlers
-- have fixed search_path, postgres ownership, and no direct EXECUTE for API roles.
-- The six existing MVP security-definer RPCs remain as-is: five mutations call the
-- identity-bound is_bbk_chief_editor() gate; all six EXECUTE ACLs are authenticated-only.
-- Storage policies are managed separately through the Supabase Storage policy interface.

BEGIN;

CREATE SCHEMA bbk_public_projection AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA bbk_public_projection FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA bbk_public_projection TO anon, authenticated;
CREATE TABLE bbk_public_projection.articles (
  id text PRIMARY KEY,
  slug text NOT NULL,
  published_at timestamptz NOT NULL,
  payload jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(payload)='object')
);
CREATE TABLE bbk_public_projection.categories (
  id text PRIMARY KEY, name text NOT NULL, slug text NOT NULL,
  bureau_id text, description text NOT NULL, active boolean NOT NULL CHECK(active),
  sort_order integer NOT NULL
);
CREATE TABLE bbk_public_projection.site_content (
  id text PRIMARY KEY CHECK(id='global'),
  payload jsonb NOT NULL CHECK(pg_catalog.jsonb_typeof(payload)='object')
);
ALTER TABLE bbk_public_projection.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bbk_public_projection.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE bbk_public_projection.site_content ENABLE ROW LEVEL SECURITY;
CREATE POLICY bbk_public_projection_articles_read ON bbk_public_projection.articles
  FOR SELECT TO anon, authenticated USING (published_at<=pg_catalog.statement_timestamp());
CREATE POLICY bbk_public_projection_categories_read ON bbk_public_projection.categories
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY bbk_public_projection_site_content_read ON bbk_public_projection.site_content
  FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON ALL TABLES IN SCHEMA bbk_public_projection FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON bbk_public_projection.articles, bbk_public_projection.categories,
  bbk_public_projection.site_content TO anon, authenticated;

CREATE FUNCTION bbk_public_projection.project_article(
  p_id text,p_slug text,p_status text,p_published_at timestamptz,p_payload jsonb
) RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog
AS $project_article$
  SELECT COALESCE((SELECT pg_catalog.jsonb_object_agg(kv.key,kv.value)
    FROM pg_catalog.jsonb_each(p_payload) kv(key,value)
    WHERE kv.key=ANY(ARRAY['title','summary','body','category','bureauId','reporterName','imageCredit','coverageDate',
      'createdAt','updatedAt','correctionNote','correctedAt','contentLabel','videoUrl','recordDate','recordKind'])), '{}'::jsonb)
  || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'heroImage',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'heroImage')='string' THEN p_payload->'heroImage' END,
    'additionalImages',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'additionalImages')='array' THEN COALESCE((
      SELECT pg_catalog.jsonb_agg(x.value ORDER BY x.ordinality)
      FROM pg_catalog.jsonb_array_elements(p_payload->'additionalImages') WITH ORDINALITY x(value,ordinality)
      WHERE pg_catalog.jsonb_typeof(x.value)='string'), '[]'::jsonb) END,
    'publicSources',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'publicSources')='string' THEN p_payload->'publicSources' END,
    'imageCaptions',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'imageCaptions')='array' THEN COALESCE((
      SELECT pg_catalog.jsonb_agg(x.value ORDER BY x.ordinality)
      FROM pg_catalog.jsonb_array_elements(p_payload->'imageCaptions') WITH ORDINALITY x(value,ordinality)
      WHERE pg_catalog.jsonb_typeof(x.value)='string'), '[]'::jsonb) END,
    'quote',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'quote')='object' THEN NULLIF(
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'text',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{quote,text}')='string' THEN p_payload#>'{quote,text}' END,
        'speaker',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{quote,speaker}')='string' THEN p_payload#>'{quote,speaker}' END,
        'designation',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{quote,designation}')='string' THEN p_payload#>'{quote,designation}' END
      )), '{}'::jsonb) END
  ))
  || CASE WHEN pg_catalog.jsonb_typeof(p_payload->'recordMeta')='object' THEN
    CASE WHEN pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'jenis',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,jenis}')='string' THEN p_payload#>'{recordMeta,jenis}' END,
      'tarikh',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,tarikh}')='string' THEN p_payload#>'{recordMeta,tarikh}' END,
      'masa',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,masa}')='string' THEN p_payload#>'{recordMeta,masa}' END,
      'tempat',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,tempat}')='string' THEN p_payload#>'{recordMeta,tempat}' END,
      'penganjur',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,penganjur}')='string' THEN p_payload#>'{recordMeta,penganjur}' END
    )) <> '{}'::jsonb THEN pg_catalog.jsonb_build_object('recordMeta',pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'jenis',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,jenis}')='string' THEN p_payload#>'{recordMeta,jenis}' END,
      'tarikh',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,tarikh}')='string' THEN p_payload#>'{recordMeta,tarikh}' END,
      'masa',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,masa}')='string' THEN p_payload#>'{recordMeta,masa}' END,
      'tempat',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,tempat}')='string' THEN p_payload#>'{recordMeta,tempat}' END,
      'penganjur',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,penganjur}')='string' THEN p_payload#>'{recordMeta,penganjur}' END
    ))) ELSE '{}'::jsonb END ELSE '{}'::jsonb END
  || pg_catalog.jsonb_build_object('id',p_id,'slug',p_slug,'status',p_status,'publishedAt',p_published_at);
$project_article$;
ALTER FUNCTION bbk_public_projection.project_article(text,text,text,timestamptz,jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.project_article(text,text,text,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION bbk_public_projection.project_site_content(p_payload jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog
AS $project_site$
  SELECT pg_catalog.jsonb_build_object(
    'settings',pg_catalog.jsonb_build_object(
      'editorName',p_payload#>'{settings,editorName}',
      'organizationVerified',p_payload#>'{settings,organizationVerified}',
      'facebookUrl',p_payload#>'{settings,facebookUrl}',
      'instagramUrl',p_payload#>'{settings,instagramUrl}',
      'whatsappUrl',p_payload#>'{settings,whatsappUrl}',
      'contactEmail',p_payload#>'{settings,contactEmail}'),
    'announcements',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id',a.value->'id','text',a.value->'text','articleSlug',a.value->'articleSlug',
      'active',a.value->'active','priority',a.value->'priority','createdAt',a.value->'createdAt')
      ORDER BY a.value->>'createdAt' DESC) FROM pg_catalog.jsonb_array_elements(p_payload->'announcements') a(value)
      WHERE a.value->'active'='true'::jsonb),'[]'::jsonb));
$project_site$;
ALTER FUNCTION bbk_public_projection.project_site_content(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.project_site_content(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION bbk_public_projection.sync_article_projection()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $sync_article$
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM bbk_public_projection.articles WHERE id=OLD.id;
    RETURN OLD;
  END IF;
  IF NEW.status='published' AND NEW.published_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    INSERT INTO bbk_public_projection.articles(id,slug,published_at,payload)
    VALUES(NEW.id,NEW.slug,NEW.published_at,bbk_public_projection.project_article(NEW.id,NEW.slug,NEW.status,NEW.published_at,NEW.payload))
    ON CONFLICT(id) DO UPDATE SET slug=EXCLUDED.slug,published_at=EXCLUDED.published_at,payload=EXCLUDED.payload;
  ELSE
    DELETE FROM bbk_public_projection.articles WHERE id=NEW.id;
  END IF;
  RETURN NEW;
END;
$sync_article$;
ALTER FUNCTION bbk_public_projection.sync_article_projection() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.sync_article_projection() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER editorial_articles_sync_public_projection
  AFTER INSERT OR UPDATE OR DELETE ON public.editorial_articles
  FOR EACH ROW EXECUTE FUNCTION bbk_public_projection.sync_article_projection();

CREATE FUNCTION bbk_public_projection.sync_category_projection()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $sync_category$
BEGIN
  IF TG_OP='DELETE' OR NEW.active IS DISTINCT FROM true THEN
    DELETE FROM bbk_public_projection.categories WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
    RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
  END IF;
  INSERT INTO bbk_public_projection.categories(id,name,slug,bureau_id,description,active,sort_order)
  VALUES(NEW.id,NEW.name,NEW.slug,NEW.bureau_id,NEW.description,NEW.active,NEW.sort_order)
  ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,slug=EXCLUDED.slug,bureau_id=EXCLUDED.bureau_id,
    description=EXCLUDED.description,active=true,sort_order=EXCLUDED.sort_order;
  RETURN NEW;
END;
$sync_category$;
ALTER FUNCTION bbk_public_projection.sync_category_projection() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.sync_category_projection() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER editorial_categories_sync_public_projection
  AFTER INSERT OR UPDATE OR DELETE ON public.editorial_categories
  FOR EACH ROW EXECUTE FUNCTION bbk_public_projection.sync_category_projection();

CREATE FUNCTION bbk_public_projection.sync_site_projection()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $sync_site$
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM bbk_public_projection.site_content WHERE id=OLD.id;
    RETURN OLD;
  END IF;
  INSERT INTO bbk_public_projection.site_content(id,payload)
  VALUES(NEW.id,bbk_public_projection.project_site_content(NEW.payload))
  ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload;
  RETURN NEW;
END;
$sync_site$;
ALTER FUNCTION bbk_public_projection.sync_site_projection() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.sync_site_projection() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER editorial_site_content_sync_public_projection
  AFTER INSERT OR UPDATE OR DELETE ON public.editorial_site_content
  FOR EACH ROW EXECUTE FUNCTION bbk_public_projection.sync_site_projection();

-- Backfill the public-only projections after triggers are installed. No source
-- table SELECT grant is given to anon or authenticated for this projection path.
INSERT INTO bbk_public_projection.articles(id,slug,published_at,payload)
SELECT a.id,a.slug,a.published_at,bbk_public_projection.project_article(a.id,a.slug,a.status,a.published_at,a.payload)
  FROM public.editorial_articles a
 WHERE a.status='published' AND a.published_at IS NOT NULL AND a.deleted_at IS NULL;
INSERT INTO bbk_public_projection.categories(id,name,slug,bureau_id,description,active,sort_order)
SELECT c.id,c.name,c.slug,c.bureau_id,c.description,c.active,c.sort_order
  FROM public.editorial_categories c WHERE c.active IS TRUE;
INSERT INTO bbk_public_projection.site_content(id,payload)
SELECT c.id,bbk_public_projection.project_site_content(c.payload)
  FROM public.editorial_site_content c WHERE c.id='global';

CREATE OR REPLACE VIEW public.public_editorial_articles
  WITH (security_invoker=true,security_barrier=true) AS
SELECT id,slug,published_at,payload FROM bbk_public_projection.articles
 WHERE published_at<=pg_catalog.statement_timestamp();
CREATE OR REPLACE VIEW public.public_editorial_categories
  WITH (security_invoker=true,security_barrier=true) AS
SELECT id,name,slug,bureau_id,description,active,sort_order FROM bbk_public_projection.categories;
CREATE OR REPLACE VIEW public.public_site_content
  WITH (security_invoker=true,security_barrier=true) AS
SELECT payload FROM bbk_public_projection.site_content WHERE id='global';
ALTER VIEW public.public_editorial_articles OWNER TO postgres;
ALTER VIEW public.public_editorial_categories OWNER TO postgres;
ALTER VIEW public.public_site_content OWNER TO postgres;
REVOKE ALL ON TABLE public.public_editorial_articles,public.public_editorial_categories,public.public_site_content
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.public_editorial_articles,public.public_editorial_categories,public.public_site_content
  TO anon,authenticated;

COMMIT;
