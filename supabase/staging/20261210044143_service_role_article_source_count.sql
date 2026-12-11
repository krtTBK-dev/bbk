-- Allow the server-only service role to count source rows so the public
-- API can distinguish first-time snapshot onboarding from a legitimately empty
-- public projection after articles have been archived or retracted.
BEGIN;
GRANT SELECT ON TABLE public.editorial_articles TO service_role;
COMMIT;
