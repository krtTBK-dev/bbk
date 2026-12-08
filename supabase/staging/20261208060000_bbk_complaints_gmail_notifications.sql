-- Private public-submission store plus a durable notification outbox.
-- The public API inserts with the server-only service_role key; no anon insert
-- or public read policy exists. Editors can review rows through the authenticated API.
CREATE TABLE IF NOT EXISTS public.editorial_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_key uuid NOT NULL UNIQUE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  contact text NOT NULL CHECK (length(contact) BETWEEN 1 AND 120),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 3000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved')),
  notification_status text NOT NULL DEFAULT 'pending'
    CHECK (notification_status IN ('pending', 'processing', 'sent', 'failed')),
  notification_attempts integer NOT NULL DEFAULT 0 CHECK (notification_attempts BETWEEN 0 AND 5),
  notification_next_attempt_at timestamptz NOT NULL DEFAULT now(),
  notification_lease_token uuid,
  notification_lease_expires_at timestamptz,
  notification_error_code text CHECK (notification_error_code IS NULL OR notification_error_code ~ '^[a-zA-Z0-9_-]{1,80}$'),
  notification_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT editorial_complaints_processing_lease_ck CHECK (
    (notification_status = 'processing' AND notification_lease_token IS NOT NULL AND notification_lease_expires_at IS NOT NULL)
    OR notification_status <> 'processing'
  )
);

ALTER TABLE public.editorial_complaints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.editorial_complaints FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.editorial_complaints TO authenticated;
GRANT UPDATE (status, updated_at) ON TABLE public.editorial_complaints TO authenticated;
GRANT ALL ON TABLE public.editorial_complaints TO service_role;

DROP POLICY IF EXISTS editorial_complaints_editor_read ON public.editorial_complaints;
CREATE POLICY editorial_complaints_editor_read ON public.editorial_complaints
  FOR SELECT TO authenticated USING (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_complaints_editor_update ON public.editorial_complaints;
CREATE POLICY editorial_complaints_editor_update ON public.editorial_complaints
  FOR UPDATE TO authenticated USING (public.is_bbk_editor()) WITH CHECK (public.is_bbk_editor());

CREATE INDEX IF NOT EXISTS editorial_complaints_pending_notification_idx
  ON public.editorial_complaints (notification_next_attempt_at, created_at)
  WHERE notification_status IN ('pending', 'processing');

CREATE SCHEMA IF NOT EXISTS bbk_internal AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA bbk_internal FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA bbk_internal TO authenticated, service_role;

CREATE OR REPLACE FUNCTION bbk_internal.claim_bbk_complaint_notification(p_id uuid)
RETURNS TABLE (
  id uuid,
  submission_key uuid,
  name text,
  contact text,
  subject text,
  message text,
  created_at timestamptz,
  attempts integer,
  lease_token uuid
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  WITH candidate AS (
    SELECT c.id
    FROM public.editorial_complaints AS c
    WHERE c.id = p_id
      AND c.notification_attempts < 5
      AND (
        (c.notification_status = 'pending' AND c.notification_next_attempt_at <= pg_catalog.now())
        OR (c.notification_status = 'processing' AND c.notification_lease_expires_at < pg_catalog.now())
      )
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.editorial_complaints AS c
  SET notification_status = 'processing',
      notification_attempts = c.notification_attempts + 1,
      notification_lease_token = pg_catalog.gen_random_uuid(),
      notification_lease_expires_at = pg_catalog.now() + interval '3 minutes',
      updated_at = pg_catalog.now()
  FROM candidate
  WHERE c.id = candidate.id
  RETURNING c.id, c.submission_key, c.name, c.contact, c.subject, c.message, c.created_at,
            c.notification_attempts, c.notification_lease_token;
$$;
ALTER FUNCTION bbk_internal.claim_bbk_complaint_notification(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_internal.claim_bbk_complaint_notification(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bbk_internal.claim_bbk_complaint_notification(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_bbk_complaint_notification(p_id uuid)
RETURNS TABLE (
  id uuid,
  submission_key uuid,
  name text,
  contact text,
  subject text,
  message text,
  created_at timestamptz,
  attempts integer,
  lease_token uuid
)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$ SELECT * FROM bbk_internal.claim_bbk_complaint_notification(p_id); $$;
ALTER FUNCTION public.claim_bbk_complaint_notification(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.claim_bbk_complaint_notification(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_bbk_complaint_notification(uuid) TO service_role;
