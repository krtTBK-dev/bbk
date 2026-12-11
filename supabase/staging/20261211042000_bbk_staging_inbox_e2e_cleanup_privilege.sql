-- Staging-only privilege required by the isolated editorial E2E cleanup runner.
-- The outbox remains private; only the trusted service_role can remove rows created
-- for a uniquely tagged staging acceptance complaint after the test has completed.
-- No browser role or production project receives this privilege.
BEGIN;
REVOKE DELETE ON TABLE public.editorial_complaint_notification_outbox
  FROM PUBLIC, anon, authenticated;
GRANT DELETE ON TABLE public.editorial_complaint_notification_outbox TO service_role;
COMMIT;
