-- RECONSTRUCTED SOURCE: not the byte-for-byte original historical migration.
-- Reconstructed on 2026-12-11 from the read-only staging catalog and the
-- reviewed consolidated production baseline. The live staging migration
-- version 20261208060000 is already applied; do not replay it on staging.
-- This copy restores the schema source for clean, isolated staging rebuilds.

BEGIN;

CREATE SEQUENCE public.editorial_complaint_reference_seq
  AS bigint START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
REVOKE ALL ON SEQUENCE public.editorial_complaint_reference_seq
  FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.editorial_complaint_reference_seq TO service_role;

CREATE TABLE public.editorial_complaints (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  submission_key uuid NOT NULL UNIQUE,
  reference_number text NOT NULL UNIQUE,
  access_code_hash text NOT NULL CHECK (access_code_hash ~ '^[a-f0-9]{64}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  contact text NOT NULL CHECK (length(contact) BETWEEN 1 AND 120),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 3000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','resolved')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX editorial_complaints_inbox_idx
  ON public.editorial_complaints(status, created_at DESC);

CREATE TABLE public.editorial_complaint_communications (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  complaint_id uuid NOT NULL
    REFERENCES public.editorial_complaints(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('public_reply','internal_note','status_change')),
  visibility text NOT NULL CHECK (visibility IN ('public','internal')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  status_from text CHECK (status_from IS NULL OR status_from IN ('open','reviewing','resolved')),
  status_to text CHECK (status_to IS NULL OR status_to IN ('open','reviewing','resolved')),
  actor_user_id uuid,
  actor_role text NOT NULL CHECK (actor_role IN ('chief_editor','assistant_chief_editor')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CHECK ((event_type='public_reply' AND visibility='public')
      OR (event_type<>'public_reply' AND visibility='internal'))
);
CREATE INDEX editorial_complaint_communications_history_idx
  ON public.editorial_complaint_communications(complaint_id,created_at,id);

ALTER TABLE public.editorial_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_complaint_communications ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE
  public.editorial_complaints,public.editorial_complaint_communications
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE
  public.editorial_complaints,public.editorial_complaint_communications
  TO service_role;

CREATE POLICY editorial_complaints_editor_read
  ON public.editorial_complaints
  FOR SELECT TO authenticated USING (public.is_bbk_editor());
CREATE POLICY editorial_complaint_communications_editor_read
  ON public.editorial_complaint_communications
  FOR SELECT TO authenticated USING (public.is_bbk_editor());

CREATE FUNCTION public.assign_editorial_complaint_reference()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog
AS $function$
BEGIN
  IF NEW.reference_number IS NULL OR NEW.reference_number = '' THEN
    NEW.reference_number := 'BBK-' || to_char(pg_catalog.now() AT TIME ZONE 'UTC','YYYY') || '-' ||
      lpad(nextval('public.editorial_complaint_reference_seq')::text,8,'0');
  END IF;
  RETURN NEW;
END;
$function$;
ALTER FUNCTION public.assign_editorial_complaint_reference() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.assign_editorial_complaint_reference()
  FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER editorial_complaint_reference_before_insert
  BEFORE INSERT ON public.editorial_complaints
  FOR EACH ROW EXECUTE FUNCTION public.assign_editorial_complaint_reference();

COMMIT;
