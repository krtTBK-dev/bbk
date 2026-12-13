-- BBK backup-only Auth and Storage metadata manifest.
-- The backup role receives no direct access to Supabase-managed schemas or tables.
-- This captures a recovery inventory only; it is not an Auth dump or restore script.
DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='bbk_backup_reader') THEN
    RAISE EXCEPTION 'bbk_backup_reader must exist before installing the recovery manifest';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_namespace
    WHERE nspname='bbk_internal' AND nspowner='postgres'::regrole
  ) THEN
    RAISE EXCEPTION 'bbk_internal must exist and be owned by postgres';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION bbk_internal.bbk_backup_auth_identity_manifest()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
  SELECT pg_catalog.jsonb_build_object(
    'format', 'bbk-auth-identity-manifest-v1',
    'captured_at', pg_catalog.transaction_timestamp(),
    'project_ref', 'mplzoqudbzrevhehghbc',
    'users', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', u.id,
          'email', u.email,
          'email_confirmed_at', u.email_confirmed_at,
          'invited_at', u.invited_at,
          'created_at', u.created_at,
          'updated_at', u.updated_at,
          'last_sign_in_at', u.last_sign_in_at,
          'is_sso_user', u.is_sso_user,
          'is_anonymous', u.is_anonymous,
          'banned_until', u.banned_until,
          'provider', u.raw_app_meta_data ->> 'provider',
          'providers', u.raw_app_meta_data -> 'providers'
        ) ORDER BY u.created_at, u.id
      )
      FROM auth.users AS u
      WHERE u.deleted_at IS NULL
    ), '[]'::jsonb),
    'identities', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', i.id,
          'user_id', i.user_id,
          'provider', i.provider,
          'provider_id', i.provider_id,
          'email', i.email,
          'created_at', i.created_at,
          'updated_at', i.updated_at,
          'last_sign_in_at', i.last_sign_in_at
        ) ORDER BY i.created_at, i.id
      )
      FROM auth.identities AS i
      JOIN auth.users AS u ON u.id=i.user_id
      WHERE u.deleted_at IS NULL
    ), '[]'::jsonb),
    'storage_buckets', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', b.id,
          'name', b.name,
          'public', b.public,
          'file_size_limit', b.file_size_limit,
          'allowed_mime_types', b.allowed_mime_types,
          'avif_autodetection', b.avif_autodetection,
          'versioning_status', b.versioning_status,
          'created_at', b.created_at,
          'updated_at', b.updated_at
        ) ORDER BY b.id
      )
      FROM storage.buckets AS b
    ), '[]'::jsonb),
    'counts', pg_catalog.jsonb_build_object(
      'auth_users', (SELECT pg_catalog.count(*) FROM auth.users WHERE deleted_at IS NULL),
      'auth_identities', (SELECT pg_catalog.count(*) FROM auth.identities),
      'mfa_factors', (SELECT pg_catalog.count(*) FROM auth.mfa_factors),
      'storage_buckets', (SELECT pg_catalog.count(*) FROM storage.buckets),
      'storage_objects', (SELECT pg_catalog.count(*) FROM storage.objects),
      'large_objects', (SELECT pg_catalog.count(*) FROM pg_catalog.pg_largeobject_metadata)
    ),
    'excluded', pg_catalog.jsonb_build_array(
      'password hashes and plaintext passwords',
      'confirmation, recovery and reauthentication tokens',
      'Auth access tokens, refresh tokens and active sessions',
      'MFA TOTP secrets, WebAuthn credentials and challenge material',
      'raw user metadata and provider identity_data payloads',
      'Storage object bytes and historical object versions',
      'Supabase Auth and Storage platform configuration'
    ),
    'recovery_note', 'This is a recovery inventory, not a restorable Auth dump. Re-invite or recreate users through Supabase Auth administration, map application roles by the preserved user UUID/email, and re-enroll MFA. Never insert directly into Supabase-managed Auth tables.'
  );
$function$;

ALTER FUNCTION bbk_internal.bbk_backup_auth_identity_manifest() OWNER TO postgres;
REVOKE ALL ON FUNCTION bbk_internal.bbk_backup_auth_identity_manifest()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA bbk_internal TO bbk_backup_reader;
GRANT EXECUTE ON FUNCTION bbk_internal.bbk_backup_auth_identity_manifest()
  TO bbk_backup_reader;
