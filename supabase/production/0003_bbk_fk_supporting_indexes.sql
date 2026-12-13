-- Production additive indexes for the three remaining unindexed foreign keys
-- reported by the Supabase Database Linter on 2026-12-13.
-- No rows or access policies are changed.
BEGIN;

CREATE INDEX IF NOT EXISTS editorial_assignments_created_by_idx
  ON public.editorial_assignments (created_by);

CREATE INDEX IF NOT EXISTS editorial_brand_settings_updated_by_idx
  ON public.editorial_brand_settings (updated_by);

CREATE INDEX IF NOT EXISTS editorial_calendar_events_created_by_idx
  ON public.editorial_calendar_events (created_by);

COMMIT;
