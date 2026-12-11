-- The site identity API writes through PostgREST upsert (ON CONFLICT DO UPDATE).
-- PostgreSQL checks table-level SELECT for the upsert/returning path even though
-- column-level SELECT grants already exist. RLS still limits rows to BBK editors.
-- Write privileges remain column-scoped as defined in the privilege-hardening migration.
GRANT SELECT ON TABLE public.editorial_brand_settings TO authenticated;
