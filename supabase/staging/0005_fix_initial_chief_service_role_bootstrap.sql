-- Staging-only correction for the initial Chief Editor invitation bootstrap.
-- The public RPC and private implementation are already EXECUTE-granted only
-- to service_role by migration 0004. Rechecking request.jwt.claim.role inside
-- SECURITY DEFINER is redundant and brittle across PostgREST JWT claim formats;
-- the function ACL is the authorization boundary.
-- Apply only to Supabase project xoilwpfffnhzemvftwxs. Never production.

BEGIN;

CREATE OR REPLACE FUNCTION bbk_internal.bbk_invite_initial_chief(p_email text)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_id uuid;
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
BEGIN
  IF v_email IS NULL OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Invitation email is invalid' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);

  WITH expired AS (
    UPDATE public.editorial_invitations
       SET status = 'expired'
     WHERE status = 'pending'
       AND expires_at <= pg_catalog.now()
    RETURNING id
  )
  UPDATE public.editorial_journalist_slots AS s
     SET invitation_id = NULL
    FROM expired AS e
   WHERE s.invitation_id = e.id;

  IF EXISTS (
    SELECT 1 FROM auth.users AS u
     WHERE pg_catalog.lower(pg_catalog.btrim(u.email)) = v_email
  ) THEN
    RAISE EXCEPTION 'This Auth identity already exists; operator review required before invitation'
      USING ERRCODE = '55000';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.editorial_roles
     WHERE role IN ('chief_editor', 'assistant_chief_editor')
       AND status <> 'terminated'
  ) OR EXISTS (
    SELECT 1 FROM public.editorial_invitations
     WHERE target_role IN ('chief_editor', 'assistant_chief_editor')
       AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'Initial Chief Editor slot is already occupied or reserved'
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.editorial_invitations(email, target_role, expires_at)
  VALUES (v_email, 'chief_editor', pg_catalog.now() + interval '7 days')
  RETURNING id INTO v_id;

  INSERT INTO public.editorial_auth_outbox(invitation_id, operation)
  VALUES (v_id, 'send_invitation');

  INSERT INTO public.editorial_role_audit(actor_kind, invitation_id, event, new_role, new_status)
  VALUES ('service_role', v_id, 'chief_invited', 'chief_editor', 'pending');

  RETURN v_id;
END;
$function$;

ALTER FUNCTION bbk_internal.bbk_invite_initial_chief(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_internal.bbk_invite_initial_chief(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bbk_internal.bbk_invite_initial_chief(text) TO service_role;

-- Keep the exposed PostgREST wrapper locked to service_role as well.
REVOKE ALL ON FUNCTION public.bbk_invite_initial_chief(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bbk_invite_initial_chief(text) TO service_role;

COMMIT;
