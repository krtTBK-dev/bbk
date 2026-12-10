BEGIN;

-- Public byline is a reader-facing field. Keep all other payload fields
-- explicitly allowlisted; internal editorial metadata remains excluded.
CREATE OR REPLACE FUNCTION bbk_public_projection.project_article(
  p_id text,p_slug text,p_status text,p_published_at timestamptz,p_payload jsonb
) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog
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

INSERT INTO bbk_public_projection.articles (id, slug, published_at, payload)
SELECT a.id, a.slug, a.published_at,
       bbk_public_projection.project_article(a.id, a.slug, a.status, a.published_at, a.payload)
FROM public.editorial_articles AS a
WHERE a.status = 'published' AND a.published_at IS NOT NULL
  AND a.published_at <= pg_catalog.statement_timestamp()
  AND a.deleted_at IS NULL
ON CONFLICT (id) DO UPDATE SET
  slug = EXCLUDED.slug,
  published_at = EXCLUDED.published_at,
  payload = EXCLUDED.payload;

DELETE FROM bbk_public_projection.articles AS p
WHERE NOT EXISTS (
  SELECT 1 FROM public.editorial_articles AS a
  WHERE a.id = p.id AND a.status = 'published'
    AND a.published_at IS NOT NULL
    AND a.published_at <= pg_catalog.statement_timestamp()
    AND a.deleted_at IS NULL
);

COMMIT;