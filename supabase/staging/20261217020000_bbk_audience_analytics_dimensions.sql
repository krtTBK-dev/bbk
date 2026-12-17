-- Staging copy of production migration 0007_bbk_audience_analytics_dimensions.sql.
-- Adds the privacy-preserving dimensions required by the editorial Analytics API.
ALTER TABLE public.editorial_analytics_events
  ADD COLUMN IF NOT EXISTS referrer_host text,
  ADD COLUMN IF NOT EXISTS traffic_source text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS device_type text NOT NULL DEFAULT 'unknown';

ALTER TABLE public.editorial_analytics_events
  DROP CONSTRAINT IF EXISTS editorial_analytics_events_traffic_source_check,
  ADD CONSTRAINT editorial_analytics_events_traffic_source_check
    CHECK (traffic_source IN ('direct','facebook','instagram','whatsapp','google','bing','youtube','x','other','unknown'));

ALTER TABLE public.editorial_analytics_events
  DROP CONSTRAINT IF EXISTS editorial_analytics_events_device_type_check,
  ADD CONSTRAINT editorial_analytics_events_device_type_check
    CHECK (device_type IN ('mobile','tablet','desktop','unknown'));

ALTER TABLE public.editorial_analytics_events
  DROP CONSTRAINT IF EXISTS editorial_analytics_events_country_code_check,
  ADD CONSTRAINT editorial_analytics_events_country_code_check
    CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$');

CREATE INDEX IF NOT EXISTS editorial_analytics_events_source_created_idx
  ON public.editorial_analytics_events (traffic_source, created_at DESC);
CREATE INDEX IF NOT EXISTS editorial_analytics_events_country_created_idx
  ON public.editorial_analytics_events (country_code, created_at DESC);
CREATE INDEX IF NOT EXISTS editorial_analytics_events_device_created_idx
  ON public.editorial_analytics_events (device_type, created_at DESC);
