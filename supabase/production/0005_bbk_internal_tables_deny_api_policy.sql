-- Explicit default-deny RLS policies for internal editorial tables.
-- These tables remain inaccessible to API roles; backend service-role access
-- is unchanged because service_role bypasses RLS and existing grants are retained.
DO $bbk_internal_api_deny_policies$
DECLARE
  table_name text;
  policy_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'editorial_auth_outbox',
    'editorial_complaint_notification_outbox',
    'editorial_install_manifest',
    'editorial_journalist_slots'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=table_name
        AND c.relkind IN ('r','p')
    ) THEN
      RAISE EXCEPTION 'Required internal BBK table public.% is missing', table_name;
    END IF;
    policy_name := 'bbk_deny_api_roles_' || table_name;
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies p
      WHERE p.schemaname='public'
        AND p.tablename=table_name
        AND p.policyname=policy_name
    ) THEN
      EXECUTE pg_catalog.format(
        'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
        policy_name, table_name
      );
    END IF;
  END LOOP;
END;
$bbk_internal_api_deny_policies$;

DO $bbk_internal_api_deny_postflight$
DECLARE
  table_name text;
  policy_name text;
  policy_row record;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'editorial_auth_outbox',
    'editorial_complaint_notification_outbox',
    'editorial_install_manifest',
    'editorial_journalist_slots'
  ] LOOP
    policy_name := 'bbk_deny_api_roles_' || table_name;
    SELECT * INTO STRICT policy_row
    FROM pg_catalog.pg_policies p
    WHERE p.schemaname='public'
      AND p.tablename=table_name
      AND p.policyname=policy_name;
    IF policy_row.cmd <> 'ALL'
       OR policy_row.qual <> 'false'
       OR policy_row.with_check <> 'false'
       OR NOT ('anon' = ANY(policy_row.roles))
       OR NOT ('authenticated' = ANY(policy_row.roles)) THEN
      RAISE EXCEPTION 'Internal deny policy failed validation for public.%', table_name;
    END IF;
    IF pg_catalog.has_table_privilege('anon', 'public.' || table_name, 'SELECT')
       OR pg_catalog.has_table_privilege('authenticated', 'public.' || table_name, 'SELECT') THEN
      RAISE EXCEPTION 'Unexpected direct SELECT privilege on public.%', table_name;
    END IF;
  END LOOP;
END;
$bbk_internal_api_deny_postflight$;
