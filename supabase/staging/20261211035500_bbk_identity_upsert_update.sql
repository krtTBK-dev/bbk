-- PostgREST implements on_conflict=merge-duplicates as INSERT ... ON CONFLICT DO UPDATE.
-- PostgreSQL/PostgREST requires table-level UPDATE for this API operation;
-- column-level UPDATE grants alone are insufficient for its generated upsert.
-- RLS remains enabled and the existing editor-only UPDATE policy restricts the global row.
-- No anon or public write privilege is granted.
GRANT UPDATE ON TABLE public.editorial_brand_settings TO authenticated;
