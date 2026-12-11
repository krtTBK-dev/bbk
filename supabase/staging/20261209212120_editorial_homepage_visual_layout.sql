BEGIN;

CREATE TABLE IF NOT EXISTS public.editorial_homepage_layout (
  id text PRIMARY KEY CHECK (id = 'global'),
  payload jsonb NOT NULL DEFAULT '{"sections":[]}'::jsonb
    CHECK (jsonb_typeof(payload) = 'object'),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.editorial_homepage_layout ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.editorial_homepage_layout FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.editorial_homepage_layout TO service_role;

COMMIT;
