-- RECONSTRUCTED SOURCE: not the byte-for-byte original historical migration.
-- The function body and ACL were read from live staging pg_proc on 2026-12-11.
-- The original applied version 20261208070000 is already present remotely.
-- This file records the verified service-role-only execution boundary.

BEGIN;

CREATE FUNCTION public.manage_editorial_complaint(
  p_complaint_id uuid,
  p_status text,
  p_event_type text,
  p_body text,
  p_actor_user_id uuid,
  p_actor_role text
) RETURNS boolean
LANGUAGE plpgsql
SET search_path=pg_catalog
AS $function$
DECLARE
  v_old_status text;
  v_visibility text;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('open','reviewing','resolved')
     OR p_event_type IS NULL OR p_event_type NOT IN ('public_reply','internal_note','status_change')
     OR p_actor_role IS NULL OR p_actor_role NOT IN ('chief_editor','assistant_chief_editor')
     OR p_body IS NULL OR length(btrim(p_body)) NOT BETWEEN 1 AND 4000
     OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'invalid complaint action' USING ERRCODE='22023';
  END IF;

  v_visibility := CASE WHEN p_event_type='public_reply' THEN 'public' ELSE 'internal' END;

  SELECT status INTO v_old_status
    FROM public.editorial_complaints
   WHERE id=p_complaint_id
   FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.editorial_complaints
     SET status=p_status,updated_at=pg_catalog.now()
   WHERE id=p_complaint_id;

  INSERT INTO public.editorial_complaint_communications
    (complaint_id,event_type,visibility,body,status_from,status_to,actor_user_id,actor_role)
  VALUES
    (p_complaint_id,p_event_type,v_visibility,btrim(p_body),v_old_status,p_status,p_actor_user_id,p_actor_role);

  RETURN true;
END;
$function$;

ALTER FUNCTION public.manage_editorial_complaint(uuid,text,text,text,uuid,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.manage_editorial_complaint(uuid,text,text,text,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_editorial_complaint(uuid,text,text,text,uuid,text)
  TO service_role;

COMMIT;
