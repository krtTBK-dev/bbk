-- Staging-only supporting indexes for the 10 foreign keys reported by Supabase Database Linter.
-- Target: xoilwpfffnhzemvftwxs. This migration is not a production approval.
-- These additive indexes make parent deletes/updates and role/audit lookups efficient.
BEGIN;

CREATE INDEX IF NOT EXISTS editorial_auth_outbox_invitation_id_idx
  ON public.editorial_auth_outbox (invitation_id);

CREATE INDEX IF NOT EXISTS editorial_auth_outbox_user_id_idx
  ON public.editorial_auth_outbox (user_id);

CREATE INDEX IF NOT EXISTS editorial_homepage_layout_updated_by_idx
  ON public.editorial_homepage_layout (updated_by);

CREATE INDEX IF NOT EXISTS editorial_invitations_accepted_user_id_idx
  ON public.editorial_invitations (accepted_user_id);

CREATE INDEX IF NOT EXISTS editorial_invitations_created_by_idx
  ON public.editorial_invitations (created_by);

CREATE INDEX IF NOT EXISTS editorial_reviews_editor_user_id_idx
  ON public.editorial_reviews (editor_user_id);

CREATE INDEX IF NOT EXISTS editorial_role_audit_actor_user_id_idx
  ON public.editorial_role_audit (actor_user_id);

CREATE INDEX IF NOT EXISTS editorial_role_audit_invitation_id_idx
  ON public.editorial_role_audit (invitation_id);

CREATE INDEX IF NOT EXISTS editorial_role_audit_subject_user_id_idx
  ON public.editorial_role_audit (subject_user_id);

CREATE INDEX IF NOT EXISTS editorial_site_content_updated_by_idx
  ON public.editorial_site_content (updated_by);

COMMIT;
