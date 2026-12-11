BEGIN;

CREATE OR REPLACE FUNCTION bbk_internal.bbk_restore_staging_orphaned_chief_fixture(p_email text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
  v_user_id uuid;
  v_invitation_id uuid;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted staging fixture recovery required' USING ERRCODE = '42501';
  END IF;
  IF v_email IS DISTINCT FROM 'bbk_chief_test@gmail.com' THEN
    RAISE EXCEPTION 'Only the dedicated staging Chief test identity may be recovered' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);

  SELECT u.id INTO STRICT v_user_id
    FROM auth.users u
   WHERE pg_catalog.lower(pg_catalog.btrim(u.email)) = v_email
     AND u.email_confirmed_at IS NOT NULL;

  IF EXISTS (SELECT 1 FROM public.editorial_roles r WHERE r.user_id = v_user_id) THEN
    RAISE EXCEPTION 'Staging fixture already has a role; refusing overwrite' USING ERRCODE = '55000';
  END IF;

  SELECT i.id INTO STRICT v_invitation_id
    FROM public.editorial_invitations i
   WHERE i.email = v_email
     AND i.target_role = 'chief_editor'
     AND i.status = 'accepted'
     AND i.accepted_user_id = v_user_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.editorial_profiles p WHERE p.user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'Existing onboarding profile is missing; refusing recovery' USING ERRCODE = '55000';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.editorial_role_audit a
     WHERE a.invitation_id = v_invitation_id
       AND a.actor_user_id = v_user_id
       AND a.subject_user_id = v_user_id
       AND a.event = 'onboarding_completed'
       AND a.new_role = 'chief_editor'
       AND a.new_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Accepted invitation has no matching immutable Chief onboarding audit' USING ERRCODE = '55000';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.editorial_roles r
     WHERE r.role = 'chief_editor'
       AND r.status = 'active'
       AND r.user_id <> v_user_id
  ) THEN
    RAISE EXCEPTION 'Another active Chief Editor prevents fixture recovery' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.editorial_roles(user_id, role, status)
  VALUES (v_user_id, 'chief_editor', 'active');

  INSERT INTO public.editorial_role_audit(
    actor_kind, subject_user_id, invitation_id, event, new_role, new_status, note
  ) VALUES (
    'service_role', v_user_id, v_invitation_id, 'acceptance_fixture_restored',
    'chief_editor', 'active', 'Restored the dedicated staging Chief acceptance fixture from its accepted invitation and onboarding audit.'
  );

  RETURN pg_catalog.jsonb_build_object(
    'restored', true, 'userId', v_user_id, 'role', 'chief_editor', 'status', 'active'
  );
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION bbk_internal.bbk_restore_staging_orphaned_chief_fixture(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bbk_internal.bbk_restore_staging_orphaned_chief_fixture(text) TO service_role;

CREATE OR REPLACE FUNCTION public.bbk_restore_staging_orphaned_chief_fixture(p_email text)
RETURNS jsonb
LANGUAGE sql
SET search_path TO 'pg_catalog'
AS $function$
  SELECT bbk_internal.bbk_restore_staging_orphaned_chief_fixture($1)
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.bbk_restore_staging_orphaned_chief_fixture(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bbk_restore_staging_orphaned_chief_fixture(text) TO service_role;

COMMIT;
