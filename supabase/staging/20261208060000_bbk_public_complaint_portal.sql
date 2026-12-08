-- Durable complaint portal (no email dependency). Public users can submit and
-- retrieve only a narrowly scoped public view using a high-entropy access code.
CREATE SEQUENCE IF NOT EXISTS public.editorial_complaint_reference_seq;

CREATE TABLE IF NOT EXISTS public.editorial_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_key uuid NOT NULL UNIQUE,
  reference_number text NOT NULL UNIQUE,
  access_code_hash text NOT NULL CHECK (access_code_hash ~ '^[a-f0-9]{64}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  contact text NOT NULL CHECK (length(contact) BETWEEN 1 AND 120),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 3000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.assign_editorial_complaint_reference()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.reference_number IS NULL OR NEW.reference_number = '' THEN
    NEW.reference_number := 'BBK-' || to_char(pg_catalog.now() AT TIME ZONE 'UTC', 'YYYY') || '-' ||
      lpad(nextval('public.editorial_complaint_reference_seq')::text, 8, '0');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION public.assign_editorial_complaint_reference() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.assign_editorial_complaint_reference() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS editorial_complaint_reference_before_insert ON public.editorial_complaints;
CREATE TRIGGER editorial_complaint_reference_before_insert
  BEFORE INSERT ON public.editorial_complaints FOR EACH ROW
  EXECUTE FUNCTION public.assign_editorial_complaint_reference();

CREATE TABLE IF NOT EXISTS public.editorial_complaint_communications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.editorial_complaints(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('public_reply', 'internal_note', 'status_change')),
  visibility text NOT NULL CHECK (visibility IN ('public', 'internal')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  status_from text CHECK (status_from IS NULL OR status_from IN ('open', 'reviewing', 'resolved')),
  status_to text CHECK (status_to IS NULL OR status_to IN ('open', 'reviewing', 'resolved')),
  actor_user_id uuid,
  actor_role text NOT NULL CHECK (actor_role IN ('chief_editor', 'assistant_chief_editor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((event_type = 'public_reply' AND visibility = 'public') OR
         (event_type <> 'public_reply' AND visibility = 'internal'))
);
CREATE INDEX IF NOT EXISTS editorial_complaints_inbox_idx
  ON public.editorial_complaints (status, created_at DESC);
CREATE INDEX IF NOT EXISTS editorial_complaint_communications_history_idx
  ON public.editorial_complaint_communications (complaint_id, created_at, id);

ALTER TABLE public.editorial_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_complaint_communications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.editorial_complaints FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.editorial_complaint_communications FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.editorial_complaints TO service_role;
GRANT ALL ON TABLE public.editorial_complaint_communications TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.editorial_complaint_reference_seq TO service_role;

DROP POLICY IF EXISTS editorial_complaints_editor_read ON public.editorial_complaints;
DROP POLICY IF EXISTS editorial_complaints_editor_update ON public.editorial_complaints;
CREATE POLICY editorial_complaints_editor_read ON public.editorial_complaints
  FOR SELECT TO authenticated USING (public.is_bbk_editor());
DROP POLICY IF EXISTS editorial_complaint_communications_editor_read ON public.editorial_complaint_communications;
CREATE POLICY editorial_complaint_communications_editor_read ON public.editorial_complaint_communications
  FOR SELECT TO authenticated USING (public.is_bbk_editor());

CREATE OR REPLACE FUNCTION public.manage_editorial_complaint(
  p_complaint_id uuid,
  p_status text,
  p_event_type text,
  p_body text,
  p_actor_user_id uuid,
  p_actor_role text
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  v_old_status text;
  v_visibility text;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('open', 'reviewing', 'resolved') OR
     p_event_type IS NULL OR p_event_type NOT IN ('public_reply', 'internal_note', 'status_change') OR
     p_actor_role IS NULL OR p_actor_role NOT IN ('chief_editor', 'assistant_chief_editor') OR
     p_body IS NULL OR length(btrim(p_body)) NOT BETWEEN 1 AND 4000 OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'invalid complaint action' USING ERRCODE = '22023';
  END IF;
  v_visibility := CASE WHEN p_event_type = 'public_reply' THEN 'public' ELSE 'internal' END;
  SELECT status INTO v_old_status FROM public.editorial_complaints WHERE id = p_complaint_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.editorial_complaints SET status = p_status, updated_at = pg_catalog.now()
    WHERE id = p_complaint_id;
  INSERT INTO public.editorial_complaint_communications
    (complaint_id,event_type,visibility,body,status_from,status_to,actor_user_id,actor_role)
  VALUES (p_complaint_id,p_event_type,v_visibility,btrim(p_body),v_old_status,p_status,p_actor_user_id,p_actor_role);
  RETURN true;
END;
$$;
ALTER FUNCTION public.manage_editorial_complaint(uuid,text,text,text,uuid,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.manage_editorial_complaint(uuid,text,text,text,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_editorial_complaint(uuid,text,text,text,uuid,text) TO service_role;
