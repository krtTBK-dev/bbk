-- DRAFT ONLY — BBK editorial org/RBAC/onboarding/succession proposal.
-- Depends on staging 0001_editorial_bootstrap.sql and reviewed 0002 staging support.
-- Never apply to staging/production without CTO approval and valid restore point.
-- No Auth service-role key is stored in SQL or exposed to a browser.

BEGIN;

-- 0002's fixed-address Chief Editor bootstrap is incompatible with invitation-
-- based role assignment. The replacement below issues an invitation only; the
-- confirmed Auth identity receives its role on one-time onboarding completion.
DROP FUNCTION public.bootstrap_bbk_staging_chief_editor(uuid);
-- 0002's probe was not used by the E2E runner and adds no useful authorization.
DROP FUNCTION public.editorial_staging_recovery_probe();

ALTER TABLE public.editorial_roles
  DROP CONSTRAINT editorial_roles_role_check;
DROP INDEX public.editorial_roles_single_chief_editor;
ALTER TABLE public.editorial_roles
  ADD COLUMN status text NOT NULL DEFAULT 'active',
  ADD CONSTRAINT editorial_roles_role_check CHECK (role IN (
    'chief_editor', 'assistant_chief_editor', 'journalist'
  )),
  ADD CONSTRAINT editorial_roles_status_check CHECK (status IN (
    'pending_approval', 'active', 'suspended', 'terminated'
  ));

-- One live/reserved row per editor office. Terminated rows remain as history;
-- suspended rows retain their office and cannot be silently replaced.
CREATE UNIQUE INDEX editorial_roles_one_editor_per_office
  ON public.editorial_roles(role)
  WHERE role IN ('chief_editor', 'assistant_chief_editor') AND status <> 'terminated';
CREATE INDEX editorial_roles_journalist_capacity
  ON public.editorial_roles(status)
  WHERE role = 'journalist' AND status IN ('pending_approval', 'active');

-- PII is isolated from role/authorization state. Email remains authoritative in
-- auth.users and is never copied from browser metadata into an access decision.
CREATE TABLE public.editorial_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(full_name)) BETWEEN 1 AND 120),
  age smallint NOT NULL CHECK (age BETWEEN 1 AND 120),
  gender text NOT NULL CHECK (gender IN ('female','male','non_binary','self_described','prefer_not_to_say')),
  gender_detail text,
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CHECK ((gender = 'self_described' AND pg_catalog.length(pg_catalog.btrim(COALESCE(gender_detail,''))) BETWEEN 1 AND 60)
      OR (gender <> 'self_described' AND gender_detail IS NULL))
);

-- A pending invitation reserves a role slot. The raw Supabase Auth invite link
-- is never stored; Auth's one-time link plus confirmed email is checked at claim.
CREATE TABLE public.editorial_invitations (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  email text NOT NULL CHECK (email = pg_catalog.lower(pg_catalog.btrim(email))
    AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  target_role text NOT NULL CHECK (target_role IN (
    'chief_editor','assistant_chief_editor','journalist'
  )),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending','accepted','cancelled','expired'
  )),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK ((status = 'accepted' AND accepted_user_id IS NOT NULL AND accepted_at IS NOT NULL)
      OR (status <> 'accepted' AND accepted_user_id IS NULL AND accepted_at IS NULL))
);
CREATE UNIQUE INDEX editorial_invitations_one_pending_per_email
  ON public.editorial_invitations(email) WHERE status = 'pending';
CREATE INDEX editorial_invitations_capacity
  ON public.editorial_invitations(target_role, expires_at) WHERE status = 'pending';

-- Three concrete slot rows make journalist capacity an integrity constraint,
-- not a count-then-insert race across MVCC snapshots.
CREATE TABLE public.editorial_journalist_slots (
  slot_number smallint PRIMARY KEY CHECK (slot_number BETWEEN 1 AND 3),
  invitation_id uuid UNIQUE REFERENCES public.editorial_invitations(id) ON DELETE SET NULL,
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  CHECK (invitation_id IS NULL OR user_id IS NULL)
);
INSERT INTO public.editorial_journalist_slots(slot_number) VALUES (1),(2),(3);
DO $journalist_slot_backfill$
DECLARE v_existing integer; v_row record;
BEGIN
  SELECT pg_catalog.count(*) INTO v_existing FROM public.editorial_roles
   WHERE role='journalist' AND status IN ('pending_approval','active');
  IF v_existing > 3 THEN
    RAISE EXCEPTION 'Existing journalist assignments exceed the three-slot limit' USING ERRCODE='54000';
  END IF;
  FOR v_row IN
    SELECT user_id, pg_catalog.row_number() OVER (ORDER BY user_id)::smallint AS slot_number
      FROM public.editorial_roles
     WHERE role='journalist' AND status IN ('pending_approval','active')
     ORDER BY user_id
  LOOP
    UPDATE public.editorial_journalist_slots SET user_id=v_row.user_id
     WHERE slot_number=v_row.slot_number;
  END LOOP;
END;
$journalist_slot_backfill$;

-- Outbox makes email invitation/session revocation retryable after the role
-- transaction commits. A server-only worker calls Supabase Auth Admin API.
CREATE TABLE public.editorial_auth_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invitation_id uuid REFERENCES public.editorial_invitations(id) ON DELETE RESTRICT,
  user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  operation text NOT NULL CHECK (operation IN ('send_invitation','disable_login','enable_login')),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','processing','completed','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  completed_at timestamptz,
  CHECK ((operation = 'send_invitation' AND invitation_id IS NOT NULL)
      OR (operation IN ('disable_login','enable_login') AND user_id IS NOT NULL))
);

-- Immutable audit events are inserted in the same transaction as each change.
CREATE TABLE public.editorial_role_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  subject_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  invitation_id uuid REFERENCES public.editorial_invitations(id) ON DELETE SET NULL,
  event text NOT NULL CHECK (event IN (
    'chief_invited','assistant_invited','journalist_invited','onboarding_completed',
    'journalist_approved','journalist_rejected','journalist_suspended','journalist_reactivated','journalist_terminated',
    'assistant_suspended','assistant_reactivated','assistant_terminated',
    'chief_suspended','chief_reactivated','chief_resigned','succession_promoted'
  )),
  old_role text,
  old_status text,
  new_role text,
  new_status text,
  note text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX editorial_role_audit_recent ON public.editorial_role_audit(created_at DESC);

-- Existing articles are retained with author_user_id NULL; no reporter identity
-- is inferred from old JSON. New journalist-owned articles are assigned by RPC.
ALTER TABLE public.editorial_articles
  ADD COLUMN author_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX editorial_articles_author_status
  ON public.editorial_articles(author_user_id, status, updated_at DESC)
  WHERE deleted_at IS NULL;

-- Role predicates trust only the signed Auth identity plus database role/status.
-- They deliberately remove 0001's single hard-coded email identity check.
CREATE OR REPLACE FUNCTION public.is_bbk_chief_editor()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.editorial_roles r JOIN auth.users u ON u.id = r.user_id
     WHERE r.user_id = auth.uid() AND r.role = 'chief_editor' AND r.status = 'active'
       AND u.email_confirmed_at IS NOT NULL
       AND pg_catalog.lower(pg_catalog.btrim(u.email)) =
           pg_catalog.lower(pg_catalog.btrim(COALESCE(auth.jwt()->>'email','')))
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_bbk_assistant_chief_editor()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.editorial_roles r JOIN auth.users u ON u.id = r.user_id
     WHERE r.user_id = auth.uid() AND r.role = 'assistant_chief_editor' AND r.status = 'active'
       AND u.email_confirmed_at IS NOT NULL
       AND pg_catalog.lower(pg_catalog.btrim(u.email)) =
           pg_catalog.lower(pg_catalog.btrim(COALESCE(auth.jwt()->>'email','')))
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_bbk_journalist()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.editorial_roles r JOIN auth.users u ON u.id = r.user_id
     WHERE r.user_id = auth.uid() AND r.role = 'journalist' AND r.status = 'active'
       AND u.email_confirmed_at IS NOT NULL
       AND pg_catalog.lower(pg_catalog.btrim(u.email)) =
           pg_catalog.lower(pg_catalog.btrim(COALESCE(auth.jwt()->>'email','')))
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_bbk_editor()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
  SELECT public.is_bbk_chief_editor() OR public.is_bbk_assistant_chief_editor();
$function$;

ALTER FUNCTION public.is_bbk_chief_editor() OWNER TO postgres;
ALTER FUNCTION public.is_bbk_assistant_chief_editor() OWNER TO postgres;
ALTER FUNCTION public.is_bbk_journalist() OWNER TO postgres;
ALTER FUNCTION public.is_bbk_editor() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_bbk_chief_editor() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_bbk_assistant_chief_editor() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_bbk_journalist() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_bbk_editor() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_bbk_chief_editor() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_bbk_assistant_chief_editor() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_bbk_journalist() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_bbk_editor() TO authenticated;

-- The client roles cannot mutate role/profile/invitation/audit/outbox/capacity tables.
REVOKE ALL ON public.editorial_roles, public.editorial_profiles,
  public.editorial_invitations, public.editorial_role_audit,
  public.editorial_auth_outbox, public.editorial_journalist_slots FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.editorial_roles, public.editorial_profiles,
  public.editorial_invitations, public.editorial_role_audit TO authenticated;
GRANT SELECT ON public.editorial_roles, public.editorial_profiles,
  public.editorial_invitations TO service_role;
GRANT SELECT, UPDATE ON public.editorial_auth_outbox TO service_role;

ALTER TABLE public.editorial_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_role_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_auth_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_journalist_slots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS editorial_roles_self_read ON public.editorial_roles;
CREATE POLICY editorial_roles_self_or_editor_read ON public.editorial_roles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_bbk_editor());
CREATE POLICY editorial_profiles_self_or_editor_read ON public.editorial_profiles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_bbk_editor());
CREATE POLICY editorial_invitations_editor_read ON public.editorial_invitations FOR SELECT TO authenticated
  USING (public.is_bbk_editor());
CREATE POLICY editorial_role_audit_editor_read ON public.editorial_role_audit FOR SELECT TO authenticated
  USING (public.is_bbk_editor());

DROP POLICY IF EXISTS editorial_articles_chief_editor_read ON public.editorial_articles;
CREATE POLICY editorial_articles_editor_or_owner_read ON public.editorial_articles FOR SELECT TO authenticated
  USING (public.is_bbk_editor() OR (public.is_bbk_journalist() AND author_user_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS editorial_reviews_chief_editor_read ON public.editorial_reviews;
CREATE POLICY editorial_reviews_editor_or_owner_read ON public.editorial_reviews FOR SELECT TO authenticated
  USING (public.is_bbk_editor() OR EXISTS (
    SELECT 1 FROM public.editorial_articles a
     WHERE a.id = editorial_reviews.article_id AND a.author_user_id = (SELECT auth.uid())
       AND public.is_bbk_journalist()
  ));
DROP POLICY IF EXISTS editorial_media_chief_editor ON public.editorial_media;
CREATE POLICY editorial_media_editor_only ON public.editorial_media FOR ALL TO authenticated
  USING (public.is_bbk_editor()) WITH CHECK (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_categories_chief_editor_read ON public.editorial_categories;
CREATE POLICY editorial_categories_editor_read ON public.editorial_categories FOR SELECT TO authenticated
  USING (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_site_content_chief_editor_read ON public.editorial_site_content;
CREATE POLICY editorial_site_content_editor_read ON public.editorial_site_content FOR SELECT TO authenticated
  USING (public.is_bbk_editor());

-- Storage policies are installed below in this migration after the new role
-- predicates are defined. They are scoped to the existing newsroom-media bucket;
-- there is deliberately no anon SELECT policy because public-bucket downloads
-- do not require object listing, and journalists receive no shared-media writes.

-- All helper functions are database-owned and service/API roles cannot write
-- their tables directly. Invitation RPCs serialize capacity checks with one
-- global transaction advisory lock (namespace 1111640144, key 10).
CREATE FUNCTION public.bbk_invite_initial_chief(p_email text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_id uuid; v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted onboarding service required' USING ERRCODE = '42501';
  END IF;
  IF v_email IS NULL OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Invitation email is invalid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  WITH expired AS (
    UPDATE public.editorial_invitations SET status='expired'
     WHERE status='pending' AND expires_at <= pg_catalog.now() RETURNING id
  )
  UPDATE public.editorial_journalist_slots s SET invitation_id=NULL
   FROM expired e WHERE s.invitation_id=e.id;
  IF EXISTS (SELECT 1 FROM auth.users u
              WHERE pg_catalog.lower(pg_catalog.btrim(u.email))=v_email) THEN
    RAISE EXCEPTION 'This Auth identity already exists; operator review required before invitation' USING ERRCODE='55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.editorial_roles WHERE role IN ('chief_editor','assistant_chief_editor') AND status <> 'terminated')
     OR EXISTS (SELECT 1 FROM public.editorial_invitations WHERE target_role IN ('chief_editor','assistant_chief_editor') AND status='pending') THEN
    RAISE EXCEPTION 'Initial Chief Editor slot is already occupied or reserved' USING ERRCODE = '55000';
  END IF;
  INSERT INTO public.editorial_invitations(email,target_role,expires_at)
  VALUES (v_email,'chief_editor',pg_catalog.now()+interval '7 days') RETURNING id INTO v_id;
  INSERT INTO public.editorial_auth_outbox(invitation_id,operation) VALUES(v_id,'send_invitation');
  INSERT INTO public.editorial_role_audit(invitation_id,event,new_role,new_status)
  VALUES(v_id,'chief_invited','chief_editor','pending');
  RETURN v_id;
END;
$function$;

CREATE FUNCTION public.bbk_invite_assistant_chief(p_email text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_id uuid; v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN RAISE EXCEPTION 'Chief Editor required' USING ERRCODE='42501'; END IF;
  IF v_email IS NULL OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Invitation email is invalid' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  WITH expired AS (
    UPDATE public.editorial_invitations SET status='expired'
     WHERE status='pending' AND expires_at <= pg_catalog.now() RETURNING id
  )
  UPDATE public.editorial_journalist_slots s SET invitation_id=NULL
   FROM expired e WHERE s.invitation_id=e.id;
  IF EXISTS (SELECT 1 FROM auth.users u
              WHERE pg_catalog.lower(pg_catalog.btrim(u.email))=v_email) THEN
    RAISE EXCEPTION 'This Auth identity already exists; operator review required before invitation' USING ERRCODE='55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.editorial_roles WHERE role='assistant_chief_editor' AND status <> 'terminated')
     OR EXISTS (SELECT 1 FROM public.editorial_invitations WHERE target_role='assistant_chief_editor' AND status='pending') THEN
    RAISE EXCEPTION 'Assistant Editor slot is occupied or reserved' USING ERRCODE='55000';
  END IF;
  INSERT INTO public.editorial_invitations(email,target_role,created_by,expires_at)
  VALUES(v_email,'assistant_chief_editor',auth.uid(),pg_catalog.now()+interval '7 days') RETURNING id INTO v_id;
  INSERT INTO public.editorial_auth_outbox(invitation_id,operation) VALUES(v_id,'send_invitation');
  INSERT INTO public.editorial_role_audit(actor_user_id,invitation_id,event,new_role,new_status)
  VALUES(auth.uid(),v_id,'assistant_invited','assistant_chief_editor','pending');
  RETURN v_id;
END;
$function$;

CREATE FUNCTION public.bbk_invite_journalist(p_email text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_id uuid; v_email text := pg_catalog.lower(pg_catalog.btrim(p_email)); v_slot smallint; v_slot_rows integer;
BEGIN
  IF NOT public.is_bbk_editor() THEN RAISE EXCEPTION 'Active editor required' USING ERRCODE='42501'; END IF;
  IF v_email IS NULL OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Invitation email is invalid' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  WITH expired AS (
    UPDATE public.editorial_invitations SET status='expired'
     WHERE status='pending' AND expires_at <= pg_catalog.now() RETURNING id
  )
  UPDATE public.editorial_journalist_slots s SET invitation_id=NULL
   FROM expired e WHERE s.invitation_id=e.id;
  SELECT slot_number INTO v_slot FROM public.editorial_journalist_slots
   WHERE invitation_id IS NULL AND user_id IS NULL
   ORDER BY slot_number LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'All three journalist slots are active or reserved' USING ERRCODE='54000'; END IF;
  IF EXISTS (SELECT 1 FROM auth.users u
              WHERE pg_catalog.lower(pg_catalog.btrim(u.email))=v_email) THEN
    RAISE EXCEPTION 'This Auth identity already exists; operator review required before invitation' USING ERRCODE='55000';
  END IF;
  INSERT INTO public.editorial_invitations(email,target_role,created_by,expires_at)
  VALUES(v_email,'journalist',auth.uid(),pg_catalog.now()+interval '7 days') RETURNING id INTO v_id;
  UPDATE public.editorial_journalist_slots SET invitation_id=v_id
   WHERE slot_number=v_slot AND invitation_id IS NULL AND user_id IS NULL;
  GET DIAGNOSTICS v_slot_rows = ROW_COUNT;
  IF v_slot_rows <> 1 THEN RAISE EXCEPTION 'Journalist slot was concurrently reserved' USING ERRCODE='54000'; END IF;
  RAISE NOTICE 'JOURNALIST_SLOT_CLAIM invitation=% slot=% email=%',v_id,v_slot,v_email;
  INSERT INTO public.editorial_auth_outbox(invitation_id,operation) VALUES(v_id,'send_invitation');
  INSERT INTO public.editorial_role_audit(actor_user_id,invitation_id,event,new_role,new_status)
  VALUES(auth.uid(),v_id,'journalist_invited','journalist','pending');
  RETURN v_id;
END;
$function$;

CREATE FUNCTION public.bbk_complete_editorial_onboarding(
  p_invitation_id uuid, p_full_name text, p_age smallint, p_gender text,
  p_gender_detail text, p_phone text
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_inv public.editorial_invitations%ROWTYPE; v_email text; v_confirmed boolean; v_status text; v_role text; v_slot smallint;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authenticated invite recipient required' USING ERRCODE='42501'; END IF;
  IF NULLIF(pg_catalog.btrim(p_full_name),'') IS NULL OR pg_catalog.length(pg_catalog.btrim(p_full_name))>120
     OR p_age IS NULL OR p_age NOT BETWEEN 1 AND 120
     OR p_gender IS NULL OR p_gender NOT IN ('female','male','non_binary','self_described','prefer_not_to_say')
     OR (p_gender='self_described' AND pg_catalog.length(pg_catalog.btrim(COALESCE(p_gender_detail,''))) NOT BETWEEN 1 AND 60)
     OR (p_gender<>'self_described' AND p_gender_detail IS NOT NULL)
     OR p_phone IS NULL OR p_phone !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Onboarding profile fields are invalid' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  SELECT pg_catalog.lower(pg_catalog.btrim(u.email)), u.email_confirmed_at IS NOT NULL
    INTO v_email, v_confirmed FROM auth.users u WHERE u.id=auth.uid() FOR SHARE;
  IF NOT FOUND OR NOT v_confirmed THEN RAISE EXCEPTION 'Confirmed Auth identity required' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_inv FROM public.editorial_invitations i
   WHERE i.id=p_invitation_id AND i.status='pending' AND i.expires_at>pg_catalog.now()
     AND i.email=v_email FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation is invalid, expired, already used, or belongs to another email' USING ERRCODE='42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.editorial_roles WHERE user_id=auth.uid()) THEN
    RAISE EXCEPTION 'Auth identity already has an editorial role' USING ERRCODE='55000';
  END IF;
  v_role := v_inv.target_role;
  IF v_role='chief_editor' AND EXISTS (
      SELECT 1 FROM public.editorial_roles WHERE role IN ('chief_editor','assistant_chief_editor') AND status<>'terminated'
    ) THEN RAISE EXCEPTION 'Editor office already occupied' USING ERRCODE='55000';
  ELSIF v_role='assistant_chief_editor' AND (
      NOT EXISTS (SELECT 1 FROM public.editorial_roles WHERE role='chief_editor' AND status='active')
      OR EXISTS (SELECT 1 FROM public.editorial_roles WHERE role='assistant_chief_editor' AND status<>'terminated')
    ) THEN RAISE EXCEPTION 'Assistant Editor slot unavailable' USING ERRCODE='55000';
  ELSIF v_role='journalist' THEN
    SELECT slot_number INTO v_slot FROM public.editorial_journalist_slots
     WHERE invitation_id=v_inv.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Journalist invitation has no reserved capacity slot' USING ERRCODE='55000'; END IF;
    v_status := 'pending_approval';
  ELSE
    v_status := 'active';
  END IF;
  UPDATE public.editorial_invitations SET status='accepted',accepted_user_id=auth.uid(),accepted_at=pg_catalog.now()
   WHERE id=v_inv.id;
  INSERT INTO public.editorial_roles(user_id,role,status) VALUES(auth.uid(),v_role,v_status);
  IF v_role='journalist' THEN
    UPDATE public.editorial_journalist_slots SET invitation_id=NULL,user_id=auth.uid() WHERE slot_number=v_slot;
  END IF;
  INSERT INTO public.editorial_profiles(user_id,full_name,age,gender,gender_detail,phone)
  VALUES(auth.uid(),pg_catalog.btrim(p_full_name),p_age,p_gender,NULLIF(pg_catalog.btrim(p_gender_detail),''),p_phone);
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,invitation_id,event,new_role,new_status)
  VALUES(auth.uid(),auth.uid(),v_inv.id,'onboarding_completed',v_role,v_status);
  RETURN pg_catalog.jsonb_build_object('role',v_role,'status',v_status);
END;
$function$;

CREATE FUNCTION public.bbk_approve_journalist(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_old text;
BEGIN
  IF NOT public.is_bbk_editor() THEN RAISE EXCEPTION 'Active editor required' USING ERRCODE='42501'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  SELECT status INTO v_old FROM public.editorial_roles
   WHERE user_id=p_user_id AND role='journalist' FOR UPDATE;
  IF NOT FOUND OR v_old<>'pending_approval' THEN RAISE EXCEPTION 'Journalist is not awaiting approval' USING ERRCODE='55000'; END IF;
  IF (SELECT pg_catalog.count(*) FROM public.editorial_roles WHERE role='journalist' AND status='active') >= 3 THEN
    RAISE EXCEPTION 'Three active journalist slots are already occupied' USING ERRCODE='54000';
  END IF;
  UPDATE public.editorial_roles SET status='active' WHERE user_id=p_user_id;
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,event,old_role,old_status,new_role,new_status)
  VALUES(auth.uid(),p_user_id,'journalist_approved','journalist','pending_approval','journalist','active');
  RETURN pg_catalog.jsonb_build_object('userId',p_user_id,'role','journalist','status','active');
END;
$function$;

CREATE FUNCTION public.bbk_reject_journalist(p_user_id uuid,p_note text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_old text;
BEGIN
  IF NOT public.is_bbk_editor() THEN RAISE EXCEPTION 'Active editor required' USING ERRCODE='42501'; END IF;
  IF p_user_id IS NULL OR NULLIF(pg_catalog.btrim(p_note),'') IS NULL OR pg_catalog.length(p_note)>1000 THEN
    RAISE EXCEPTION 'Journalist rejection request invalid' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  SELECT status INTO v_old FROM public.editorial_roles
   WHERE user_id=p_user_id AND role='journalist' FOR UPDATE;
  IF NOT FOUND OR v_old<>'pending_approval' THEN
    RAISE EXCEPTION 'Journalist is not awaiting approval' USING ERRCODE='55000';
  END IF;
  UPDATE public.editorial_roles SET status='terminated' WHERE user_id=p_user_id;
  UPDATE public.editorial_journalist_slots SET user_id=NULL WHERE user_id=p_user_id;
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,event,old_role,old_status,new_role,new_status,note)
  VALUES(auth.uid(),p_user_id,'journalist_rejected','journalist','pending_approval','journalist','terminated',pg_catalog.btrim(p_note));
  INSERT INTO public.editorial_auth_outbox(user_id,operation) VALUES(p_user_id,'disable_login');
  RETURN pg_catalog.jsonb_build_object('userId',p_user_id,'role','journalist','status','terminated');
END;
$function$;

CREATE FUNCTION public.bbk_set_journalist_status(p_user_id uuid,p_status text,p_note text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_old text; v_event text; v_operation text; v_slot smallint; v_slot_rows integer;
BEGIN
  IF NOT public.is_bbk_editor() THEN RAISE EXCEPTION 'Active editor required' USING ERRCODE='42501'; END IF;
  IF p_user_id IS NULL OR p_status IS NULL OR p_status NOT IN ('active','suspended','terminated')
     OR NULLIF(pg_catalog.btrim(p_note),'') IS NULL OR pg_catalog.length(p_note)>1000 THEN
    RAISE EXCEPTION 'Status or note invalid' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  SELECT status INTO v_old FROM public.editorial_roles
   WHERE user_id=p_user_id AND role='journalist' FOR UPDATE;
  IF NOT FOUND OR v_old='terminated' THEN RAISE EXCEPTION 'Journalist not found or already terminated' USING ERRCODE='P0002'; END IF;
  IF v_old=p_status THEN RAISE EXCEPTION 'Journalist already has requested status' USING ERRCODE='55000'; END IF;
  IF p_status='active' THEN
    IF v_old<>'suspended' THEN RAISE EXCEPTION 'Only a suspended journalist can be reactivated' USING ERRCODE='55000'; END IF;
    SELECT slot_number INTO v_slot FROM public.editorial_journalist_slots
     WHERE user_id IS NULL AND invitation_id IS NULL ORDER BY slot_number LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No journalist capacity slot is available for reactivation' USING ERRCODE='54000'; END IF;
    UPDATE public.editorial_journalist_slots SET user_id=p_user_id
     WHERE slot_number=v_slot AND user_id IS NULL AND invitation_id IS NULL;
    GET DIAGNOSTICS v_slot_rows = ROW_COUNT;
    IF v_slot_rows<>1 THEN RAISE EXCEPTION 'Journalist capacity slot was concurrently reserved' USING ERRCODE='54000'; END IF;
    v_event:='journalist_reactivated'; v_operation:='enable_login';
  ELSE
    UPDATE public.editorial_journalist_slots SET user_id=NULL WHERE user_id=p_user_id;
    v_event:=CASE WHEN p_status='suspended' THEN 'journalist_suspended' ELSE 'journalist_terminated' END;
    v_operation:='disable_login';
  END IF;
  UPDATE public.editorial_roles SET status=p_status WHERE user_id=p_user_id;
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,event,old_role,old_status,new_role,new_status,note)
  VALUES(auth.uid(),p_user_id,v_event,'journalist',v_old,'journalist',p_status,pg_catalog.btrim(p_note));
  INSERT INTO public.editorial_auth_outbox(user_id,operation) VALUES(p_user_id,v_operation);
  RETURN pg_catalog.jsonb_build_object('userId',p_user_id,'role','journalist','status',p_status);
END;
$function$;

CREATE FUNCTION public.bbk_set_assistant_chief_status(p_user_id uuid,p_status text,p_note text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_old text; v_event text; v_operation text;
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN RAISE EXCEPTION 'Chief Editor required' USING ERRCODE='42501'; END IF;
  IF p_user_id IS NULL OR p_status IS NULL OR p_status NOT IN ('active','suspended')
     OR NULLIF(pg_catalog.btrim(p_note),'') IS NULL OR pg_catalog.length(p_note)>1000 THEN
    RAISE EXCEPTION 'Assistant status request invalid' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  SELECT status INTO v_old FROM public.editorial_roles
   WHERE user_id=p_user_id AND role='assistant_chief_editor' FOR UPDATE;
  IF NOT FOUND OR v_old='terminated' THEN RAISE EXCEPTION 'Assistant role not found or terminated' USING ERRCODE='P0002'; END IF;
  IF v_old=p_status THEN RAISE EXCEPTION 'Assistant already has requested status' USING ERRCODE='55000'; END IF;
  UPDATE public.editorial_roles SET status=p_status WHERE user_id=p_user_id;
  v_event:=CASE WHEN p_status='suspended' THEN 'assistant_suspended' ELSE 'assistant_reactivated' END;
  v_operation:=CASE WHEN p_status='suspended' THEN 'disable_login' ELSE 'enable_login' END;
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,event,old_role,old_status,new_role,new_status,note)
  VALUES(auth.uid(),p_user_id,v_event,'assistant_chief_editor',v_old,'assistant_chief_editor',p_status,pg_catalog.btrim(p_note));
  INSERT INTO public.editorial_auth_outbox(user_id,operation) VALUES(p_user_id,v_operation);
  RETURN pg_catalog.jsonb_build_object('userId',p_user_id,'role','assistant_chief_editor','status',p_status);
END;
$function$;

-- Chief suspension/reactivation is an operator-only control path. The office
-- remains reserved (the partial unique index includes suspended rows), and an
-- Assistant is not silently promoted or granted hierarchy powers.
CREATE FUNCTION public.bbk_set_chief_editor_status(p_user_id uuid,p_status text,p_note text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_old text; v_event text; v_operation text;
BEGIN
  IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted account operator required' USING ERRCODE='42501';
  END IF;
  IF p_user_id IS NULL OR p_status IS NULL OR p_status NOT IN ('active','suspended')
     OR NULLIF(pg_catalog.btrim(p_note),'') IS NULL OR pg_catalog.length(p_note)>1000 THEN
    RAISE EXCEPTION 'Chief status request invalid' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  SELECT status INTO v_old FROM public.editorial_roles
   WHERE user_id=p_user_id AND role='chief_editor' FOR UPDATE;
  IF NOT FOUND OR v_old='terminated' THEN RAISE EXCEPTION 'Chief role not found or terminated' USING ERRCODE='P0002'; END IF;
  IF v_old=p_status THEN RAISE EXCEPTION 'Chief already has requested status' USING ERRCODE='55000'; END IF;
  UPDATE public.editorial_roles SET status=p_status WHERE user_id=p_user_id;
  v_event:=CASE WHEN p_status='suspended' THEN 'chief_suspended' ELSE 'chief_reactivated' END;
  v_operation:=CASE WHEN p_status='suspended' THEN 'disable_login' ELSE 'enable_login' END;
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,event,old_role,old_status,new_role,new_status,note)
  VALUES(NULL,p_user_id,v_event,'chief_editor',v_old,'chief_editor',p_status,pg_catalog.btrim(p_note));
  INSERT INTO public.editorial_auth_outbox(user_id,operation) VALUES(p_user_id,v_operation);
  RETURN pg_catalog.jsonb_build_object('userId',p_user_id,'role','chief_editor','status',p_status);
END;
$function$;

CREATE FUNCTION public.bbk_dismiss_assistant_chief(p_user_id uuid,p_note text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_old text;
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN RAISE EXCEPTION 'Chief Editor required' USING ERRCODE='42501'; END IF;
  IF p_user_id=auth.uid() OR NULLIF(pg_catalog.btrim(p_note),'') IS NULL THEN
    RAISE EXCEPTION 'Target and reason invalid' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  SELECT status INTO v_old FROM public.editorial_roles
   WHERE user_id=p_user_id AND role='assistant_chief_editor' AND status IN ('active','suspended') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active Assistant Chief Editor not found' USING ERRCODE='P0002'; END IF;
  UPDATE public.editorial_roles SET status='terminated' WHERE user_id=p_user_id;
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,event,old_role,old_status,new_role,new_status,note)
  VALUES(auth.uid(),p_user_id,'assistant_terminated','assistant_chief_editor',v_old,'assistant_chief_editor','terminated',pg_catalog.btrim(p_note));
  INSERT INTO public.editorial_auth_outbox(user_id,operation) VALUES(p_user_id,'disable_login');
  RETURN true;
END;
$function$;

CREATE FUNCTION public.bbk_resign_chief_editor(p_note text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_chief uuid := auth.uid(); v_assistant uuid; v_old text;
BEGIN
  IF NOT public.is_bbk_chief_editor() THEN RAISE EXCEPTION 'Active Chief Editor required' USING ERRCODE='42501'; END IF;
  IF NULLIF(pg_catalog.btrim(p_note),'') IS NULL OR pg_catalog.length(p_note)>1000 THEN
    RAISE EXCEPTION 'Resignation note is required' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 10);
  SELECT user_id INTO v_assistant FROM public.editorial_roles
   WHERE role='assistant_chief_editor' AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Succession blocked: active Assistant Chief Editor is required' USING ERRCODE='55000'; END IF;
  SELECT status INTO v_old FROM public.editorial_roles WHERE user_id=v_chief AND role='chief_editor' FOR UPDATE;
  IF NOT FOUND OR v_old<>'active' THEN RAISE EXCEPTION 'Chief Editor status changed concurrently' USING ERRCODE='40001'; END IF;
  UPDATE public.editorial_roles SET status='terminated' WHERE user_id=v_chief;
  UPDATE public.editorial_roles SET role='chief_editor',status='active' WHERE user_id=v_assistant;
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,event,old_role,old_status,new_role,new_status,note)
  VALUES(v_chief,v_chief,'chief_resigned','chief_editor','active','chief_editor','terminated',pg_catalog.btrim(p_note));
  INSERT INTO public.editorial_role_audit(actor_user_id,subject_user_id,event,old_role,old_status,new_role,new_status,note)
  VALUES(v_chief,v_assistant,'succession_promoted','assistant_chief_editor','active','chief_editor','active',pg_catalog.btrim(p_note));
  INSERT INTO public.editorial_auth_outbox(user_id,operation) VALUES(v_chief,'disable_login');
  RETURN pg_catalog.jsonb_build_object('chiefEditorId',v_assistant,'assistantVacant',true);
END;
$function$;

CREATE FUNCTION public.bbk_delete_journalist_article(p_article_id text,p_note text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_article public.editorial_articles%ROWTYPE; v_now timestamptz:=pg_catalog.now(); v_review_id text;
BEGIN
  IF NOT public.is_bbk_journalist() THEN RAISE EXCEPTION 'Active Journalist required' USING ERRCODE='42501'; END IF;
  IF p_article_id IS NULL OR p_article_id !~ '^[A-Za-z0-9_-]{1,120}$'
     OR NULLIF(pg_catalog.btrim(p_note),'') IS NULL OR pg_catalog.length(p_note)>1000 THEN
    RAISE EXCEPTION 'Article ID or deletion reason invalid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_article FROM public.editorial_articles WHERE id=p_article_id FOR UPDATE;
  IF NOT FOUND OR v_article.author_user_id IS DISTINCT FROM auth.uid()
     OR v_article.deleted_at IS NOT NULL OR v_article.status NOT IN ('draft','revision') THEN
    RAISE EXCEPTION 'Journalist may only delete their own active draft/revision' USING ERRCODE='42501';
  END IF;
  UPDATE public.editorial_articles SET status='archived', deleted_at=v_now, updated_at=v_now,
    payload=payload || pg_catalog.jsonb_build_object('status','archived','deletedAt',v_now,'updatedAt',v_now)
   WHERE id=p_article_id;
  v_review_id:=pg_catalog.gen_random_uuid()::text;
  INSERT INTO public.editorial_reviews(id,article_id,editor_user_id,payload,created_at)
  VALUES(v_review_id,p_article_id,auth.uid(),pg_catalog.jsonb_build_object(
    'id',v_review_id,'articleId',p_article_id,'actorRole','journalist',
    'action','journalist_deleted','note',pg_catalog.btrim(p_note),'createdAt',v_now
  ),v_now);
  RETURN true;
END;
$function$;

CREATE FUNCTION public.bbk_save_journalist_article(p_article jsonb,p_action text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $function$
DECLARE v_id text; v_slug text; v_status text; v_profile public.editorial_profiles%ROWTYPE;
        v_old public.editorial_articles%ROWTYPE; v_payload jsonb; v_now timestamptz:=pg_catalog.now(); v_review_id text;
BEGIN
  IF NOT public.is_bbk_journalist() THEN RAISE EXCEPTION 'Active Journalist required' USING ERRCODE='42501'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('save_draft','submit') OR pg_catalog.jsonb_typeof(p_article) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Action or article payload invalid' USING ERRCODE='22023';
  END IF;
  v_id:=NULLIF(pg_catalog.btrim(p_article->>'id'),''); v_slug:=NULLIF(pg_catalog.btrim(p_article->>'slug'),'');
  IF v_id IS NULL OR v_slug IS NULL OR v_id !~ '^[A-Za-z0-9_-]{1,120}$'
     OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR NULLIF(pg_catalog.btrim(p_article->>'title'),'') IS NULL OR pg_catalog.length(p_article->>'title')>180
     OR NOT EXISTS (SELECT 1 FROM public.editorial_categories c WHERE c.slug=p_article->>'category' AND c.active) THEN
    RAISE EXCEPTION 'Article identity/category invalid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_profile FROM public.editorial_profiles WHERE user_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Editorial profile missing' USING ERRCODE='55000'; END IF;
  SELECT * INTO v_old FROM public.editorial_articles WHERE id=v_id FOR UPDATE;
  IF FOUND AND (v_old.author_user_id IS DISTINCT FROM auth.uid() OR v_old.deleted_at IS NOT NULL
      OR v_old.status NOT IN ('draft','revision')) THEN
    RAISE EXCEPTION 'Journalist may only edit their own active draft/revision' USING ERRCODE='42501';
  END IF;
  v_status:=CASE WHEN p_action='submit' THEN 'pending_review' ELSE 'draft' END;
  v_payload:=p_article || pg_catalog.jsonb_build_object(
    'id',v_id,'slug',v_slug,'status',v_status,'reporterId',auth.uid()::text,
    'reporterName',v_profile.full_name,'updatedAt',v_now
  );
  INSERT INTO public.editorial_articles(id,slug,status,published_at,payload,deleted_at,created_at,updated_at,author_user_id)
  VALUES(v_id,v_slug,v_status,NULL,v_payload,NULL,v_now,v_now,auth.uid())
  ON CONFLICT(id) DO UPDATE SET slug=EXCLUDED.slug,status=EXCLUDED.status,payload=EXCLUDED.payload,updated_at=EXCLUDED.updated_at
  WHERE public.editorial_articles.author_user_id=auth.uid()
    AND public.editorial_articles.deleted_at IS NULL
    AND public.editorial_articles.status IN ('draft','revision')
  RETURNING payload INTO v_payload;
  IF NOT FOUND THEN RAISE EXCEPTION 'Journalist article ownership/transition conflict' USING ERRCODE='42501'; END IF;
  v_review_id:=pg_catalog.gen_random_uuid()::text;
  INSERT INTO public.editorial_reviews(id,article_id,editor_user_id,payload,created_at)
  VALUES(v_review_id,v_id,auth.uid(),pg_catalog.jsonb_build_object(
    'id',v_review_id,'articleId',v_id,'editorName',v_profile.full_name,
    'action',CASE WHEN p_action='submit' THEN 'submitted' ELSE 'edited' END,
    'note',CASE WHEN p_action='submit' THEN 'Wartawan menghantar artikel untuk semakan.' ELSE 'Wartawan menyimpan draf.' END,
    'createdAt',v_now
  ),v_now);
  RETURN v_payload;
END;
$function$;

-- Replace the existing management RPC bodies with editor-role guards. The RPC
-- signatures remain stable for the current API; assistant receives the same
-- operational abilities, while journalist writes use the separate owned-draft RPC.
CREATE OR REPLACE FUNCTION public.save_editorial_category(p_category jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_id text;
  v_name text;
  v_slug text;
  v_bureau_id text;
  v_description text;
  v_active boolean := true;
  v_sort_order integer := 0;
  v_old_slug text;
  v_saved public.editorial_categories%ROWTYPE;
BEGIN
  IF NOT public.is_bbk_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_category) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Kategori mesti objek JSON' USING ERRCODE = '22023';
  END IF;
  v_id := NULLIF(pg_catalog.btrim(p_category->>'id'), '');
  v_name := NULLIF(pg_catalog.btrim(p_category->>'name'), '');
  v_slug := NULLIF(pg_catalog.btrim(p_category->>'slug'), '');
  v_bureau_id := NULLIF(pg_catalog.btrim(p_category->>'bureauId'), '');
  v_description := COALESCE(p_category->>'description', '');
  IF v_id IS NULL OR v_id !~ '^[A-Za-z0-9_-]{1,120}$'
     OR v_name IS NULL OR pg_catalog.length(v_name) > 100
     OR v_slug IS NULL OR pg_catalog.length(v_slug) > 80 OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR pg_catalog.length(v_description) > 300
     OR (p_category ? 'active' AND pg_catalog.jsonb_typeof(p_category->'active') <> 'boolean')
     OR (p_category ? 'sortOrder' AND pg_catalog.jsonb_typeof(p_category->'sortOrder') <> 'number') THEN
    RAISE EXCEPTION 'Maklumat kategori tidak sah' USING ERRCODE = '22023';
  END IF;
  IF p_category ? 'active' THEN v_active := (p_category->>'active')::boolean; END IF;
  IF p_category ? 'sortOrder' THEN v_sort_order := (p_category->>'sortOrder')::integer; END IF;
  IF v_sort_order < 0 OR v_sort_order > 10000 THEN
    RAISE EXCEPTION 'Susunan kategori di luar julat' USING ERRCODE = '22023';
  END IF;

  -- Serialize all category mutations before reading active-category invariants.
  -- The xact lock is held until commit/rollback, including concurrent sessions.
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 4);

  SELECT c.slug INTO v_old_slug FROM public.editorial_categories AS c WHERE c.id = v_id;
  IF FOUND AND v_old_slug <> v_slug AND EXISTS (
    SELECT 1 FROM public.editorial_articles AS a
    WHERE a.payload->>'category' = v_old_slug AND a.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Slug kategori tidak boleh diubah selagi artikel menggunakannya' USING ERRCODE = '55000';
  END IF;
  IF NOT v_active
     AND EXISTS (SELECT 1 FROM public.editorial_categories WHERE id = v_id AND active IS TRUE)
     AND (SELECT pg_catalog.count(*) FROM public.editorial_categories WHERE active IS TRUE) <= 1 THEN
    RAISE EXCEPTION 'Sekurang-kurangnya satu kategori mesti kekal aktif' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.editorial_categories (id, name, slug, bureau_id, description, active, sort_order)
  VALUES (v_id, v_name, v_slug, v_bureau_id, v_description, v_active, v_sort_order)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name, slug = EXCLUDED.slug, bureau_id = EXCLUDED.bureau_id,
    description = EXCLUDED.description, active = EXCLUDED.active,
    sort_order = EXCLUDED.sort_order, updated_at = pg_catalog.now()
  RETURNING * INTO v_saved;
  RETURN pg_catalog.to_jsonb(v_saved);
END;
$function$;
ALTER FUNCTION public.save_editorial_category(jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.save_editorial_category(jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_editorial_category(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.deactivate_editorial_category(p_category_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_saved public.editorial_categories%ROWTYPE;
BEGIN
  IF NOT public.is_bbk_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(pg_catalog.btrim(p_category_id), '') IS NULL OR pg_catalog.length(p_category_id) > 120 THEN
    RAISE EXCEPTION 'ID kategori tidak sah' USING ERRCODE = '22023';
  END IF;
  -- Use the same transaction-scoped lock as save_editorial_category so the
  -- last-active-category check cannot race with another category mutation.
  PERFORM pg_catalog.pg_advisory_xact_lock(1111640144, 4);
  IF (SELECT pg_catalog.count(*) FROM public.editorial_categories WHERE active IS TRUE) <= 1
     AND EXISTS (SELECT 1 FROM public.editorial_categories WHERE id = p_category_id AND active IS TRUE) THEN
    RAISE EXCEPTION 'Sekurang-kurangnya satu kategori mesti kekal aktif' USING ERRCODE = '55000';
  END IF;
  UPDATE public.editorial_categories
     SET active = false, updated_at = pg_catalog.now()
   WHERE id = p_category_id
   RETURNING * INTO v_saved;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN pg_catalog.to_jsonb(v_saved);
END;
$function$;
ALTER FUNCTION public.deactivate_editorial_category(text) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.deactivate_editorial_category(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.deactivate_editorial_category(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_editorial_change(p_article jsonb, p_review jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_id text;
  v_slug text;
  v_status text;
  v_published_at timestamptz;
  v_created_at timestamptz;
  v_review_action text;
  v_review_note text;
  v_review_payload jsonb;
  v_saved_payload jsonb;
BEGIN
  IF NOT public.is_bbk_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_article) IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(p_review) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Artikel dan semakan mesti objek JSON' USING ERRCODE = '22023';
  END IF;

  v_id := NULLIF(pg_catalog.btrim(p_article->>'id'), '');
  v_slug := NULLIF(pg_catalog.btrim(p_article->>'slug'), '');
  v_status := p_article->>'status';
  IF v_id IS NULL OR v_slug IS NULL OR NULLIF(pg_catalog.btrim(p_article->>'title'), '') IS NULL
     OR pg_catalog.length(v_id) > 120 OR v_id !~ '^[A-Za-z0-9_-]+$'
     OR pg_catalog.length(p_article->>'title') > 180
     OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR p_article->>'id' IS DISTINCT FROM v_id
     OR p_article->>'slug' IS DISTINCT FROM v_slug THEN
    RAISE EXCEPTION 'Identiti artikel tidak sah' USING ERRCODE = '22023';
  END IF;
  IF v_status IS NULL OR v_status NOT IN (
    'draft','in_coverage','submitted','pending_review','revision','approved',
    'scheduled','published','archived','retracted'
  ) THEN
    RAISE EXCEPTION 'Status artikel tidak sah' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.editorial_categories AS c
    WHERE c.slug = p_article->>'category'
      AND (c.active IS TRUE OR EXISTS (
        SELECT 1 FROM public.editorial_articles AS existing
        WHERE existing.id = v_id AND existing.payload->>'category' = c.slug
          AND existing.deleted_at IS NULL
      ))
  ) THEN
    RAISE EXCEPTION 'Kategori artikel tidak aktif atau tidak wujud' USING ERRCODE = '22023';
  END IF;
  IF p_review->>'articleId' IS DISTINCT FROM v_id
     OR NULLIF(pg_catalog.btrim(p_review->>'id'), '') IS NULL
     OR pg_catalog.length(p_review->>'id') > 120
     OR (p_review->>'id') !~ '^[A-Za-z0-9_-]+$' THEN
    RAISE EXCEPTION 'Semakan tidak sepadan dengan artikel' USING ERRCODE = '22023';
  END IF;
  v_review_action := p_review->>'action';
  v_review_note := NULLIF(pg_catalog.btrim(p_review->>'note'), '');
  IF v_review_action IS NULL OR v_review_action NOT IN (
    'submitted','edited','revision_requested','approved','rejected',
    'published','scheduled','archived','retracted','corrected'
  ) OR v_review_note IS NULL THEN
    RAISE EXCEPTION 'Tindakan atau nota semakan tidak sah' USING ERRCODE = '22023';
  END IF;

  v_published_at := NULLIF(p_article->>'publishedAt', '')::timestamptz;
  IF v_status = 'published' THEN
    v_published_at := COALESCE(v_published_at, v_now);
  END IF;
  v_created_at := COALESCE(NULLIF(p_article->>'createdAt', '')::timestamptz, v_now);
  v_saved_payload := p_article || pg_catalog.jsonb_build_object(
    'id', v_id,
    'slug', v_slug,
    'status', v_status,
    'updatedAt', v_now,
    'publishedAt', v_published_at
  );
  v_review_payload := pg_catalog.jsonb_build_object(
    'id', p_review->>'id',
    'articleId', v_id,
    'editorName', COALESCE((SELECT p.full_name FROM public.editorial_profiles p WHERE p.user_id=auth.uid()), 'Editor'),
    'action', v_review_action,
    'note', v_review_note,
    'createdAt', v_now
  );

  INSERT INTO public.editorial_articles
    (id, slug, status, published_at, payload, deleted_at, created_at, updated_at, author_user_id)
  VALUES
    (v_id, v_slug, v_status, v_published_at, v_saved_payload, NULL, v_created_at, v_now, auth.uid())
  ON CONFLICT (id) DO UPDATE SET
    slug = EXCLUDED.slug,
    status = EXCLUDED.status,
    published_at = EXCLUDED.published_at,
    payload = EXCLUDED.payload,
    deleted_at = NULL,
    updated_at = EXCLUDED.updated_at
  WHERE public.editorial_articles.deleted_at IS NULL
  RETURNING payload INTO v_saved_payload;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Artikel diarkibkan tidak boleh dibuka semula melalui simpanan biasa' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.editorial_reviews (id, article_id, editor_user_id, payload, created_at)
  VALUES (p_review->>'id', v_id, auth.uid(), v_review_payload, v_now);

  RETURN v_saved_payload;
END;
$function$;
ALTER FUNCTION public.save_editorial_change(jsonb, jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.save_editorial_change(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_editorial_change(jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_editorial_article(p_article_id text, p_note text)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_article public.editorial_articles%ROWTYPE;
  v_review_id text := pg_catalog.gen_random_uuid()::text;
  v_note text := NULLIF(pg_catalog.btrim(p_note), '');
BEGIN
  IF NOT public.is_bbk_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(pg_catalog.btrim(p_article_id), '') IS NULL OR v_note IS NULL
     OR pg_catalog.length(v_note) > 1000 OR pg_catalog.length(p_article_id) > 120
     OR p_article_id !~ '^[A-Za-z0-9_-]+$' THEN
    RAISE EXCEPTION 'ID artikel dan alasan pemadaman diperlukan' USING ERRCODE = '22023';
  END IF;
  UPDATE public.editorial_articles AS a
     SET deleted_at = v_now,
         status = 'archived',
         updated_at = v_now,
         payload = a.payload || pg_catalog.jsonb_build_object(
           'status', 'archived', 'updatedAt', v_now, 'lead', false, 'editorPick', false
         )
   WHERE a.id = p_article_id AND a.deleted_at IS NULL
   RETURNING a.* INTO v_article;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Artikel tidak ditemui atau sudah dipadam' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.editorial_reviews (id, article_id, editor_user_id, payload, created_at)
  VALUES (v_review_id, v_article.id, auth.uid(), pg_catalog.jsonb_build_object(
    'id', v_review_id, 'articleId', v_article.id,
    'editorName', COALESCE((SELECT p.full_name FROM public.editorial_profiles p WHERE p.user_id=auth.uid()), 'Editor'), 'action', 'deleted', 'note', v_note, 'createdAt', v_now
  ), v_now);
  RETURN true;
END;
$function$;
ALTER FUNCTION public.delete_editorial_article(text, text) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.delete_editorial_article(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_editorial_article(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_editorial_site_content(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_saved jsonb;
BEGIN
  IF NOT public.is_bbk_editor() THEN
    RAISE EXCEPTION 'Ketua Editor diperlukan' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(p_payload->'settings') IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(p_payload->'announcements') IS DISTINCT FROM 'array'
     OR pg_catalog.octet_length(p_payload::text) > 262144 THEN
    RAISE EXCEPTION 'Kandungan laman tidak sah atau melebihi 256 KiB' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(p_payload) AS k WHERE k <> ALL (ARRAY['settings','announcements']))
     OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(p_payload->'settings') AS k WHERE k <> ALL (ARRAY[
       'editorName','organizationVerified','facebookUrl','instagramUrl','whatsappUrl','contactEmail'
     ])) THEN
    RAISE EXCEPTION 'Kunci tetapan tidak dibenarkan' USING ERRCODE = '22023';
  END IF;
  IF p_payload #> '{settings,organizationVerified}' IS DISTINCT FROM
     (SELECT payload #> '{settings,organizationVerified}' FROM public.editorial_site_content WHERE id = 'global') THEN
    RAISE EXCEPTION 'Pengesahan organisasi dikawal melalui prosedur operator, bukan editor portal' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_payload->'settings'->'editorName') IS DISTINCT FROM 'string'
     OR pg_catalog.length(p_payload->'settings'->>'editorName') > 120
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'organizationVerified') IS DISTINCT FROM 'boolean'
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'facebookUrl') IS DISTINCT FROM 'string'
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'instagramUrl') IS DISTINCT FROM 'string'
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'whatsappUrl') IS DISTINCT FROM 'string'
     OR pg_catalog.jsonb_typeof(p_payload->'settings'->'contactEmail') IS DISTINCT FROM 'string'
     OR pg_catalog.length(p_payload->'settings'->>'facebookUrl') > 500
     OR pg_catalog.length(p_payload->'settings'->>'instagramUrl') > 500
     OR pg_catalog.length(p_payload->'settings'->>'whatsappUrl') > 500
     OR pg_catalog.length(p_payload->'settings'->>'contactEmail') > 254
     OR ((p_payload->'settings'->>'facebookUrl') <> '' AND (p_payload->'settings'->>'facebookUrl') !~ '^https://')
     OR ((p_payload->'settings'->>'instagramUrl') <> '' AND (p_payload->'settings'->>'instagramUrl') !~ '^https://')
     OR ((p_payload->'settings'->>'whatsappUrl') <> '' AND (p_payload->'settings'->>'whatsappUrl') !~ '^https://') THEN
    RAISE EXCEPTION 'Tetapan laman tidak sah' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_payload->'announcements') AS a(value)
    WHERE pg_catalog.jsonb_typeof(a.value) IS DISTINCT FROM 'object'
       OR NULLIF(pg_catalog.btrim(a.value->>'id'), '') IS NULL
       OR NULLIF(pg_catalog.btrim(a.value->>'text'), '') IS NULL
       OR pg_catalog.length(a.value->>'text') > 500
       OR a.value->>'priority' IS NULL
       OR a.value->>'priority' NOT IN ('important','urgent')
       OR pg_catalog.jsonb_typeof(a.value->'active') IS DISTINCT FROM 'boolean'
       OR pg_catalog.jsonb_typeof(a.value->'createdAt') IS DISTINCT FROM 'string'
       OR (a.value ? 'articleSlug' AND a.value->>'articleSlug' IS NOT NULL AND (a.value->>'articleSlug') !~ '^[a-z0-9]+(-[a-z0-9]+)*$')
       OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(a.value) AS k WHERE k <> ALL (ARRAY['id','text','articleSlug','active','priority','createdAt']))
  ) OR (
    SELECT pg_catalog.count(*) <> pg_catalog.count(DISTINCT a.value->>'id')
    FROM pg_catalog.jsonb_array_elements(p_payload->'announcements') AS a(value)
  ) THEN
    RAISE EXCEPTION 'Senarai pengumuman tidak sah' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.editorial_site_content(id, payload, updated_by, updated_at)
  VALUES ('global', p_payload, auth.uid(), v_now)
  ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
  RETURNING payload INTO v_saved;
  RETURN v_saved;
END;
$function$;
ALTER FUNCTION public.save_editorial_site_content(jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.save_editorial_site_content(jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_editorial_site_content(jsonb) TO authenticated;

-- Initial role-aware predicates and RPCs are callable only by authenticated
-- users; each function also independently checks the current database role.
DO $grants$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS signature FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname IN (
    'bbk_invite_initial_chief','bbk_invite_assistant_chief','bbk_invite_journalist',
    'bbk_complete_editorial_onboarding','bbk_approve_journalist','bbk_reject_journalist','bbk_set_journalist_status',
    'bbk_set_assistant_chief_status','bbk_set_chief_editor_status',
    'bbk_dismiss_assistant_chief','bbk_resign_chief_editor','bbk_save_journalist_article','bbk_delete_journalist_article'
   )
  LOOP
    EXECUTE pg_catalog.format('ALTER FUNCTION %s OWNER TO postgres',r.signature);
    EXECUTE pg_catalog.format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role',r.signature);
    EXECUTE pg_catalog.format('GRANT EXECUTE ON FUNCTION %s TO authenticated',r.signature);
  END LOOP;
END;
$grants$;

REVOKE ALL ON FUNCTION public.bbk_invite_initial_chief(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bbk_invite_initial_chief(text) TO service_role;
REVOKE ALL ON FUNCTION public.bbk_set_chief_editor_status(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bbk_set_chief_editor_status(uuid,text,text) TO service_role;

-- Keep PostgREST's public schema API stable while moving privileged
-- implementations out of the exposed schema. Public wrappers are SECURITY
-- INVOKER; the non-exposed bbk_internal implementations retain the narrow
-- SECURITY DEFINER boundary, fixed search_path, and in-body identity checks.
-- Never add bbk_internal or bbk_public_projection to PostgREST's exposed schemas.
CREATE SCHEMA bbk_internal AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA bbk_internal FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA bbk_internal TO authenticated, service_role;
DO $move_definers$
DECLARE
  f record;
  v_call_args text;
  v_body text;
  v_volatility text;
  v_roles text[];
  v_role text;
BEGIN
  FOR f IN
    SELECT p.oid, p.proname, pg_catalog.pg_get_function_arguments(p.oid) AS args,
           pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
           pg_catalog.pg_get_function_result(p.oid) AS result_type,
           p.provolatile, p.pronargs, p.proargmodes, p.prokind
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.prosecdef AND p.prokind='f'
     ORDER BY p.proname, p.oid
  LOOP
    IF f.proargmodes IS NOT NULL AND EXISTS (
      SELECT 1 FROM pg_catalog.unnest(f.proargmodes) AS m(mode) WHERE m.mode NOT IN ('i','b','v')
    ) THEN
      RAISE EXCEPTION 'Unsupported OUT/TABLE argument in SECURITY DEFINER function public.%',f.proname;
    END IF;
    v_roles := CASE WHEN f.proname IN (
                      'bbk_invite_initial_chief',
                      'bbk_set_chief_editor_status',
                      'cleanup_editorial_staging_test_media'
                    ) THEN ARRAY['service_role']::text[] ELSE ARRAY['authenticated']::text[] END;
    v_call_args := CASE WHEN f.pronargs=0 THEN '' ELSE (
      SELECT pg_catalog.string_agg('$'||g.n::text, ', ' ORDER BY g.n)
        FROM pg_catalog.generate_series(1,f.pronargs) AS g(n)
    ) END;
    EXECUTE pg_catalog.format('ALTER FUNCTION public.%I(%s) SET SCHEMA bbk_internal',f.proname,f.identity_args);
    v_volatility := CASE f.provolatile WHEN 'i' THEN 'IMMUTABLE' WHEN 's' THEN 'STABLE' ELSE 'VOLATILE' END;
    v_body := pg_catalog.format('SELECT bbk_internal.%I(%s)',f.proname,v_call_args);
    EXECUTE pg_catalog.format(
      'CREATE FUNCTION public.%I(%s) RETURNS %s LANGUAGE sql %s SECURITY INVOKER SET search_path=pg_catalog AS %L',
      f.proname,f.args,f.result_type,v_volatility,v_body
    );
    EXECUTE pg_catalog.format('ALTER FUNCTION public.%I(%s) OWNER TO postgres',f.proname,f.identity_args);
    EXECUTE pg_catalog.format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated, service_role',f.proname,f.identity_args);
    EXECUTE pg_catalog.format('REVOKE ALL ON FUNCTION bbk_internal.%I(%s) FROM PUBLIC, anon, authenticated, service_role',f.proname,f.identity_args);
    FOREACH v_role IN ARRAY v_roles LOOP
      EXECUTE pg_catalog.format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO %I',f.proname,f.identity_args,v_role);
      EXECUTE pg_catalog.format('GRANT EXECUTE ON FUNCTION bbk_internal.%I(%s) TO %I',f.proname,f.identity_args,v_role);
    END LOOP;
  END LOOP;
END;
$move_definers$;

-- Anonymous readers never receive SELECT on the editorial payload tables.
-- Instead, these non-exposed tables contain only allowlisted public projections;
-- the public views are SECURITY INVOKER and therefore do not bypass RLS.
CREATE SCHEMA bbk_public_projection AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA bbk_public_projection FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA bbk_public_projection TO anon, authenticated;
CREATE TABLE bbk_public_projection.articles (
  id text PRIMARY KEY,
  slug text NOT NULL,
  published_at timestamptz NOT NULL,
  payload jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(payload)='object')
);
CREATE TABLE bbk_public_projection.categories (
  id text PRIMARY KEY, name text NOT NULL, slug text NOT NULL,
  bureau_id text, description text NOT NULL, active boolean NOT NULL CHECK(active),
  sort_order integer NOT NULL
);
CREATE TABLE bbk_public_projection.site_content (
  id text PRIMARY KEY CHECK(id='global'),
  payload jsonb NOT NULL CHECK(pg_catalog.jsonb_typeof(payload)='object')
);
ALTER TABLE bbk_public_projection.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bbk_public_projection.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE bbk_public_projection.site_content ENABLE ROW LEVEL SECURITY;
CREATE POLICY bbk_public_projection_articles_read ON bbk_public_projection.articles
  FOR SELECT TO anon, authenticated USING (published_at<=pg_catalog.statement_timestamp());
CREATE POLICY bbk_public_projection_categories_read ON bbk_public_projection.categories
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY bbk_public_projection_site_content_read ON bbk_public_projection.site_content
  FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON ALL TABLES IN SCHEMA bbk_public_projection FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON bbk_public_projection.articles, bbk_public_projection.categories,
  bbk_public_projection.site_content TO anon, authenticated;

CREATE FUNCTION bbk_public_projection.project_article(
  p_id text,p_slug text,p_status text,p_published_at timestamptz,p_payload jsonb
) RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog
AS $project_article$
  SELECT COALESCE((SELECT pg_catalog.jsonb_object_agg(kv.key,kv.value)
    FROM pg_catalog.jsonb_each(p_payload) kv(key,value)
    WHERE kv.key=ANY(ARRAY['title','summary','body','category','bureauId','imageCredit','coverageDate',
      'createdAt','updatedAt','correctionNote','correctedAt','contentLabel','videoUrl','recordDate','recordKind'])), '{}'::jsonb)
  || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'heroImage',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'heroImage')='string' THEN p_payload->'heroImage' END,
    'additionalImages',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'additionalImages')='array' THEN COALESCE((
      SELECT pg_catalog.jsonb_agg(x.value ORDER BY x.ordinality)
      FROM pg_catalog.jsonb_array_elements(p_payload->'additionalImages') WITH ORDINALITY x(value,ordinality)
      WHERE pg_catalog.jsonb_typeof(x.value)='string'), '[]'::jsonb) END,
    'publicSources',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'publicSources')='string' THEN p_payload->'publicSources' END,
    'imageCaptions',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'imageCaptions')='array' THEN COALESCE((
      SELECT pg_catalog.jsonb_agg(x.value ORDER BY x.ordinality)
      FROM pg_catalog.jsonb_array_elements(p_payload->'imageCaptions') WITH ORDINALITY x(value,ordinality)
      WHERE pg_catalog.jsonb_typeof(x.value)='string'), '[]'::jsonb) END,
    'quote',CASE WHEN pg_catalog.jsonb_typeof(p_payload->'quote')='object' THEN NULLIF(
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'text',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{quote,text}')='string' THEN p_payload#>'{quote,text}' END,
        'speaker',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{quote,speaker}')='string' THEN p_payload#>'{quote,speaker}' END,
        'designation',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{quote,designation}')='string' THEN p_payload#>'{quote,designation}' END
      )), '{}'::jsonb) END
  ))
  || CASE WHEN pg_catalog.jsonb_typeof(p_payload->'recordMeta')='object' THEN
    CASE WHEN pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'jenis',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,jenis}')='string' THEN p_payload#>'{recordMeta,jenis}' END,
      'tarikh',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,tarikh}')='string' THEN p_payload#>'{recordMeta,tarikh}' END,
      'masa',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,masa}')='string' THEN p_payload#>'{recordMeta,masa}' END,
      'tempat',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,tempat}')='string' THEN p_payload#>'{recordMeta,tempat}' END,
      'penganjur',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,penganjur}')='string' THEN p_payload#>'{recordMeta,penganjur}' END
    )) <> '{}'::jsonb THEN pg_catalog.jsonb_build_object('recordMeta',pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'jenis',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,jenis}')='string' THEN p_payload#>'{recordMeta,jenis}' END,
      'tarikh',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,tarikh}')='string' THEN p_payload#>'{recordMeta,tarikh}' END,
      'masa',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,masa}')='string' THEN p_payload#>'{recordMeta,masa}' END,
      'tempat',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,tempat}')='string' THEN p_payload#>'{recordMeta,tempat}' END,
      'penganjur',CASE WHEN pg_catalog.jsonb_typeof(p_payload#>'{recordMeta,penganjur}')='string' THEN p_payload#>'{recordMeta,penganjur}' END
    ))) ELSE '{}'::jsonb END ELSE '{}'::jsonb END
  || pg_catalog.jsonb_build_object('id',p_id,'slug',p_slug,'status',p_status,'publishedAt',p_published_at);
$project_article$;
ALTER FUNCTION bbk_public_projection.project_article(text,text,text,timestamptz,jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.project_article(text,text,text,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION bbk_public_projection.project_site_content(p_payload jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog
AS $project_site$
  SELECT pg_catalog.jsonb_build_object(
    'settings',pg_catalog.jsonb_build_object(
      'editorName',p_payload#>'{settings,editorName}',
      'organizationVerified',p_payload#>'{settings,organizationVerified}',
      'facebookUrl',p_payload#>'{settings,facebookUrl}',
      'instagramUrl',p_payload#>'{settings,instagramUrl}',
      'whatsappUrl',p_payload#>'{settings,whatsappUrl}',
      'contactEmail',p_payload#>'{settings,contactEmail}'),
    'announcements',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id',a.value->'id','text',a.value->'text','articleSlug',a.value->'articleSlug',
      'active',a.value->'active','priority',a.value->'priority','createdAt',a.value->'createdAt')
      ORDER BY a.value->>'createdAt' DESC) FROM pg_catalog.jsonb_array_elements(p_payload->'announcements') a(value)
      WHERE a.value->'active'='true'::jsonb),'[]'::jsonb));
$project_site$;
ALTER FUNCTION bbk_public_projection.project_site_content(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.project_site_content(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION bbk_public_projection.sync_article_projection()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $sync_article$
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM bbk_public_projection.articles WHERE id=OLD.id;
    RETURN OLD;
  END IF;
  IF NEW.status='published' AND NEW.published_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    INSERT INTO bbk_public_projection.articles(id,slug,published_at,payload)
    VALUES(NEW.id,NEW.slug,NEW.published_at,bbk_public_projection.project_article(NEW.id,NEW.slug,NEW.status,NEW.published_at,NEW.payload))
    ON CONFLICT(id) DO UPDATE SET slug=EXCLUDED.slug,published_at=EXCLUDED.published_at,payload=EXCLUDED.payload;
  ELSE
    DELETE FROM bbk_public_projection.articles WHERE id=NEW.id;
  END IF;
  RETURN NEW;
END;
$sync_article$;
ALTER FUNCTION bbk_public_projection.sync_article_projection() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.sync_article_projection() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER editorial_articles_sync_public_projection
  AFTER INSERT OR UPDATE OR DELETE ON public.editorial_articles
  FOR EACH ROW EXECUTE FUNCTION bbk_public_projection.sync_article_projection();

CREATE FUNCTION bbk_public_projection.sync_category_projection()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $sync_category$
BEGIN
  IF TG_OP='DELETE' OR NEW.active IS DISTINCT FROM true THEN
    DELETE FROM bbk_public_projection.categories WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
    RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
  END IF;
  INSERT INTO bbk_public_projection.categories(id,name,slug,bureau_id,description,active,sort_order)
  VALUES(NEW.id,NEW.name,NEW.slug,NEW.bureau_id,NEW.description,NEW.active,NEW.sort_order)
  ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,slug=EXCLUDED.slug,bureau_id=EXCLUDED.bureau_id,
    description=EXCLUDED.description,active=true,sort_order=EXCLUDED.sort_order;
  RETURN NEW;
END;
$sync_category$;
ALTER FUNCTION bbk_public_projection.sync_category_projection() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.sync_category_projection() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER editorial_categories_sync_public_projection
  AFTER INSERT OR UPDATE OR DELETE ON public.editorial_categories
  FOR EACH ROW EXECUTE FUNCTION bbk_public_projection.sync_category_projection();

CREATE FUNCTION bbk_public_projection.sync_site_projection()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $sync_site$
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM bbk_public_projection.site_content WHERE id=OLD.id;
    RETURN OLD;
  END IF;
  INSERT INTO bbk_public_projection.site_content(id,payload)
  VALUES(NEW.id,bbk_public_projection.project_site_content(NEW.payload))
  ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload;
  RETURN NEW;
END;
$sync_site$;
ALTER FUNCTION bbk_public_projection.sync_site_projection() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_public_projection.sync_site_projection() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER editorial_site_content_sync_public_projection
  AFTER INSERT OR UPDATE OR DELETE ON public.editorial_site_content
  FOR EACH ROW EXECUTE FUNCTION bbk_public_projection.sync_site_projection();

-- Backfill the public-only projections after triggers are installed. No source
-- table SELECT grant is given to anon or authenticated for this projection path.
INSERT INTO bbk_public_projection.articles(id,slug,published_at,payload)
SELECT a.id,a.slug,a.published_at,bbk_public_projection.project_article(a.id,a.slug,a.status,a.published_at,a.payload)
  FROM public.editorial_articles a
 WHERE a.status='published' AND a.published_at IS NOT NULL AND a.deleted_at IS NULL;
INSERT INTO bbk_public_projection.categories(id,name,slug,bureau_id,description,active,sort_order)
SELECT c.id,c.name,c.slug,c.bureau_id,c.description,c.active,c.sort_order
  FROM public.editorial_categories c WHERE c.active IS TRUE;
INSERT INTO bbk_public_projection.site_content(id,payload)
SELECT c.id,bbk_public_projection.project_site_content(c.payload)
  FROM public.editorial_site_content c WHERE c.id='global';

CREATE OR REPLACE VIEW public.public_editorial_articles
  WITH (security_invoker=true,security_barrier=true) AS
SELECT id,slug,published_at,payload FROM bbk_public_projection.articles
 WHERE published_at<=pg_catalog.statement_timestamp();
CREATE OR REPLACE VIEW public.public_editorial_categories
  WITH (security_invoker=true,security_barrier=true) AS
SELECT id,name,slug,bureau_id,description,active,sort_order FROM bbk_public_projection.categories;
CREATE OR REPLACE VIEW public.public_site_content
  WITH (security_invoker=true,security_barrier=true) AS
SELECT payload FROM bbk_public_projection.site_content WHERE id='global';
ALTER VIEW public.public_editorial_articles OWNER TO postgres;
ALTER VIEW public.public_editorial_categories OWNER TO postgres;
ALTER VIEW public.public_site_content OWNER TO postgres;
REVOKE ALL ON TABLE public.public_editorial_articles,public.public_editorial_categories,public.public_site_content
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.public_editorial_articles,public.public_editorial_categories,public.public_site_content
  TO anon,authenticated;

-- Install only the BBK newsroom policies on Supabase's platform-owned table.
-- A public bucket provides object download without an anon SELECT/list policy.
-- Upsert semantics are covered by authenticated SELECT+INSERT+UPDATE policies.
DO $storage_preflight$
DECLARE v_objects_owner oid;
BEGIN
  SELECT c.relowner INTO v_objects_owner FROM pg_catalog.pg_class c
   WHERE c.oid='storage.objects'::regclass;
  IF v_objects_owner IS NULL OR NOT pg_catalog.pg_has_role(current_user,v_objects_owner,'USAGE') THEN
    RAISE EXCEPTION 'Cannot install version-controlled newsroom-media policies: migration role % is not storage.objects owner/member; request the approved Storage-policy migration role before any DDL',current_user;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='newsroom-media' AND public IS TRUE
      AND file_size_limit=10485760
      AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[]
      AND cardinality(allowed_mime_types)=4) THEN
    RAISE EXCEPTION 'newsroom-media bucket does not match the reviewed staging bucket contract';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policy
      WHERE polrelid='storage.objects'::regclass
        AND polname NOT IN ('bbk_newsroom_media_editor_select','bbk_newsroom_media_editor_insert',
          'bbk_newsroom_media_editor_update','bbk_newsroom_media_editor_delete')) THEN
    RAISE EXCEPTION 'Unexpected storage.objects policy exists; inspect policy OR semantics before installing BBK rules';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policy WHERE polrelid='storage.objects'::regclass) THEN
    RAISE EXCEPTION 'BBK newsroom Storage policy names already exist; this migration must not replace policy state';
  END IF;
END;
$storage_preflight$;
CREATE POLICY bbk_newsroom_media_editor_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='newsroom-media' AND public.is_bbk_editor());
CREATE POLICY bbk_newsroom_media_editor_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='newsroom-media' AND public.is_bbk_editor()
    AND owner_id=(SELECT auth.uid()::text));
CREATE POLICY bbk_newsroom_media_editor_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id='newsroom-media' AND public.is_bbk_editor())
  WITH CHECK (bucket_id='newsroom-media' AND public.is_bbk_editor());
CREATE POLICY bbk_newsroom_media_editor_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='newsroom-media' AND public.is_bbk_editor());

-- Preserve the internal manifest's intentional fail-closed isolation: no API
-- grants and RLS enabled with no policy means no anon/authenticated visibility.

-- Move all BBK SECURITY DEFINER implementations out of the PostgREST-exposed
-- public schema. Keep stable public RPC signatures as SECURITY INVOKER wrappers.

-- Compatibility: the five established management RPCs keep their signatures,
-- but their authorization guard changes from Chief-only to active editor.
COMMIT;
