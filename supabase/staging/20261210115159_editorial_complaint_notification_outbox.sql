-- Staging-only durable complaint notification outbox.
-- Supabase target: xoilwpfffnhzemvftwxs. Never apply this migration to production.
BEGIN;

-- Durable complaint email queue. Its row is created within the same transaction
-- as the complaint, so an accepted complaint can never lose its notification intent.
CREATE TABLE public.editorial_complaint_notification_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  complaint_id uuid NOT NULL UNIQUE
    REFERENCES public.editorial_complaints(id) ON DELETE RESTRICT,
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending','processing','completed','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz DEFAULT pg_catalog.now(),
  failure_code text
    CHECK (failure_code IS NULL OR failure_code ~ '^[a-zA-Z0-9_-]{1,80}$'),
  delivery_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  completed_at timestamptz,
  CHECK ((state='completed' AND completed_at IS NOT NULL)
      OR (state<>'completed' AND completed_at IS NULL))
);
ALTER TABLE public.editorial_complaint_notification_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.editorial_complaint_notification_outbox
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE public.editorial_complaint_notification_outbox TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.editorial_complaint_notification_outbox_id_seq TO service_role;
CREATE INDEX editorial_complaint_notification_pending_claim
  ON public.editorial_complaint_notification_outbox(next_attempt_at,id) WHERE state='pending';
CREATE INDEX editorial_complaint_notification_stale_lease
  ON public.editorial_complaint_notification_outbox(updated_at,id) WHERE state='processing';

CREATE FUNCTION public.enqueue_editorial_complaint_notification()
RETURNS trigger LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog
AS $function$
BEGIN
  INSERT INTO public.editorial_complaint_notification_outbox(complaint_id)
  VALUES (NEW.id);
  RETURN NEW;
END;
$function$;
ALTER FUNCTION public.enqueue_editorial_complaint_notification() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.enqueue_editorial_complaint_notification()
  FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER editorial_complaint_notification_after_insert
  AFTER INSERT ON public.editorial_complaints
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_editorial_complaint_notification();

CREATE FUNCTION public.claim_editorial_complaint_notification_outbox(p_id bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $function$
DECLARE
  v_row public.editorial_complaint_notification_outbox%ROWTYPE;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_reclaimed boolean := false;
BEGIN
  IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted complaint notification worker required' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_id < 1 THEN
    RAISE EXCEPTION 'Complaint notification outbox id is invalid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_row FROM public.editorial_complaint_notification_outbox
   WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_row.state='processing' THEN
    IF v_row.updated_at >= v_now - interval '10 minutes' THEN RETURN NULL; END IF;
    v_reclaimed := true;
  ELSIF v_row.state<>'pending'
     OR (v_row.next_attempt_at IS NOT NULL AND v_row.next_attempt_at>v_now) THEN
    RETURN NULL;
  END IF;
  IF v_row.delivery_started_at IS NOT NULL
     AND v_row.delivery_started_at<=v_now - interval '20 hours' THEN
    UPDATE public.editorial_complaint_notification_outbox
       SET state='failed',failure_code='delivery_ambiguous',
           delivery_started_at=NULL,next_attempt_at=NULL,updated_at=v_now
     WHERE id=v_row.id RETURNING * INTO v_row;
    RETURN pg_catalog.jsonb_build_object(
      'outcome','failed_ambiguous_delivery','reclaimed',v_reclaimed,'row_id',v_row.id
    );
  END IF;
  IF v_row.attempts>=5 THEN
    UPDATE public.editorial_complaint_notification_outbox
       SET state='failed',
           failure_code=CASE WHEN delivery_started_at IS NOT NULL
             THEN 'delivery_ambiguous' ELSE COALESCE(failure_code,'attempt_limit') END,
           delivery_started_at=NULL,next_attempt_at=NULL,updated_at=v_now
     WHERE id=v_row.id RETURNING * INTO v_row;
    RETURN pg_catalog.jsonb_build_object(
      'outcome','failed_attempt_limit','reclaimed',v_reclaimed,'row_id',v_row.id
    );
  END IF;
  UPDATE public.editorial_complaint_notification_outbox
     SET state='processing',attempts=attempts+1,failure_code=NULL,updated_at=v_now
   WHERE id=v_row.id RETURNING * INTO v_row;
  RETURN pg_catalog.jsonb_build_object(
    'outcome','claimed','reclaimed',v_reclaimed,'row',pg_catalog.to_jsonb(v_row)
  );
END;
$function$;
ALTER FUNCTION public.claim_editorial_complaint_notification_outbox(bigint) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.claim_editorial_complaint_notification_outbox(bigint)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_editorial_complaint_notification_outbox(bigint)
  TO service_role;

COMMIT;
