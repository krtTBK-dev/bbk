import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(new URL('../supabase/production/0001_bbk_editorial_production_baseline.sql', import.meta.url), 'utf8');
assert.match(migration, /md5\(v_function\.prosrc\)<>'23eb07c247315e6487a266866af55de5'/);
assert.match(migration, /v_trigger\.evtenabled<>'O'/);
assert.match(migration, /has_function_privilege\('service_role',v_function\.oid,'EXECUTE'\)/);
const executableMigration = migration.replace(/DO \$production_rls_preflight\$[\s\S]*?\$production_rls_preflight\$;/, '');
assert.notEqual(executableMigration, migration, 'PGlite cannot execute PostgreSQL event-trigger catalogs; only that live-platform preflight is omitted from the emulator run.');
assert.doesNotMatch(migration, /cleanup_editorial_staging|acceptance_fixture_restored|bootstrap_bbk_staging|editorial_staging_recovery_probe/i);
assert.doesNotMatch(migration, /^\s*CREATE\s+POLICY\s+newsroom_media_/im, 'Storage policies remain a separate platform-owner step');
assert.doesNotMatch(migration, /(?:GRANT|REVOKE)\b[^;]*\bON\s+(?:TABLE\s+)?storage\.objects/i, 'never mutate platform-owned Storage ACLs');
assert.match(migration, /bbk_editorial_production_baseline/);
assert.match(migration, /editorial_complaint_communications/);
assert.match(migration, /editorial_homepage_layout/);
assert.match(migration, /'reporterName'/);

const db = new PGlite();
try {
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE ROLE bbk_backup_reader NOLOGIN NOINHERIT BYPASSRLS;
    CREATE ROLE supabase_storage_admin NOLOGIN;
    CREATE SCHEMA auth;
    CREATE SCHEMA storage;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY,
      email text NOT NULL,
      email_confirmed_at timestamptz,
      invited_at timestamptz,
      raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
    );
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
    $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL,
      file_size_limit bigint, allowed_mime_types text[],
      created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
    );
    CREATE TABLE storage.objects (
      id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
      bucket_id text NOT NULL REFERENCES storage.buckets(id), name text NOT NULL,
      owner_id text,
      UNIQUE(bucket_id, name)
    );
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    ALTER TABLE storage.objects OWNER TO supabase_storage_admin;
    GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role, supabase_storage_admin;
    CREATE FUNCTION storage.allow_only_operation(text) RETURNS boolean LANGUAGE sql STABLE AS $function$ SELECT true $function$;
    GRANT EXECUTE ON FUNCTION storage.allow_only_operation(text) TO authenticated;
    SET ROLE supabase_storage_admin;
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated, service_role;
  `);
  await db.exec('RESET ROLE');
  const fixtureRole = (await db.query('SELECT current_user')).rows[0].current_user;
  assert.equal(fixtureRole, 'postgres', 'production baseline is applied as the database owner');
  await db.exec(executableMigration);

  const requiredTables = [
    'editorial_roles','editorial_profiles','editorial_invitations','editorial_journalist_slots',
    'editorial_auth_outbox','editorial_role_audit','editorial_articles','editorial_reviews',
    'editorial_categories','editorial_site_content','editorial_media','editorial_complaints',
    'editorial_complaint_communications','editorial_complaint_notification_outbox','editorial_homepage_layout',
  ];
  const tableRows = (await db.query(`
    SELECT c.relname, c.relrowsecurity
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r'
  `)).rows;
  for (const table of requiredTables) {
    const row = tableRows.find((item) => item.relname === table);
    assert.ok(row, `required production table exists: ${table}`);
    assert.equal(row.relrowsecurity, true, `RLS enabled: ${table}`);
  }
  assert.equal((await db.query("SELECT pg_catalog.has_schema_privilege('bbk_backup_reader','bbk_internal','USAGE')")).rows[0].has_schema_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_schema_privilege('bbk_backup_reader','bbk_public_projection','USAGE')")).rows[0].has_schema_privilege, true);
  const manifest = (await db.query("SELECT id FROM public.editorial_install_manifest")).rows;
  assert.deepEqual(manifest, [{ id: 'bbk_editorial_production_baseline' }]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_categories")).rows[0].n, 11);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_site_content WHERE id='global'")).rows[0].n, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM storage.buckets WHERE id='newsroom-media'")).rows[0].n, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_catalog.pg_policy WHERE polrelid='storage.objects'::regclass")).rows[0].n, 0);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('service_role','public.editorial_articles','SELECT')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('anon','public.editorial_complaints','SELECT')")).rows[0].has_table_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('service_role','public.editorial_complaints','INSERT')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon','public.manage_editorial_complaint(uuid,text,text,text,uuid,text)','EXECUTE')")).rows[0].has_function_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role','public.manage_editorial_complaint(uuid,text,text,text,uuid,text)','EXECUTE')")).rows[0].has_function_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('anon','public.editorial_complaint_notification_outbox','SELECT')")).rows[0].has_table_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('service_role','public.editorial_complaint_notification_outbox','SELECT')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('service_role','public.editorial_complaint_notification_outbox','INSERT')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('service_role','public.editorial_complaint_notification_outbox','UPDATE')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('service_role','public.editorial_complaint_notification_outbox','DELETE')")).rows[0].has_table_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_sequence_privilege('service_role','public.editorial_complaint_notification_outbox_id_seq','USAGE')")).rows[0].has_sequence_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon','public.claim_editorial_complaint_notification_outbox(bigint)','EXECUTE')")).rows[0].has_function_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role','public.claim_editorial_complaint_notification_outbox(bigint)','EXECUTE')")).rows[0].has_function_privilege, true);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_catalog.pg_trigger WHERE tgname='editorial_complaint_notification_after_insert' AND NOT tgisinternal")).rows[0].n, 1);
  assert.equal((await db.query("SELECT public.bbk_storage_policy_ready() AS ready")).rows[0].ready, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon','public.bbk_storage_policy_ready()','EXECUTE')")).rows[0].has_function_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role','public.bbk_storage_policy_ready()','EXECUTE')")).rows[0].has_function_privilege, true);

  await db.exec(`
    INSERT INTO public.editorial_complaints
      (submission_key,reference_number,access_code_hash,name,contact,subject,message)
    VALUES
      ('87654321-4321-4321-8321-123456789abc','',repeat('a',64),
       'Ujian BBK','uji@example.test','Ujian antrean','Aduan ujian sahaja');
  `);
  const queuedComplaint = (await db.query(`
    SELECT q.state,q.attempts,c.reference_number
    FROM public.editorial_complaint_notification_outbox q
    JOIN public.editorial_complaints c ON c.id=q.complaint_id
  `)).rows;
  assert.equal(queuedComplaint.length, 1, 'complaint insert creates exactly one outbox row');
  assert.equal(queuedComplaint[0].state, 'pending');
  assert.equal(queuedComplaint[0].attempts, 0);
  assert.match(queuedComplaint[0].reference_number, /^BBK-[0-9]{4}-[0-9]{8}$/);

  await db.exec(`
    CREATE POLICY bbk_newsroom_media_editor_select ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id='newsroom-media' AND public.is_bbk_editor());
    CREATE POLICY bbk_newsroom_media_editor_insert ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id='newsroom-media' AND public.is_bbk_editor() AND owner_id=(SELECT auth.uid()::text));
    CREATE POLICY bbk_newsroom_media_editor_update ON storage.objects FOR UPDATE TO authenticated
      USING (bucket_id='newsroom-media' AND public.is_bbk_editor())
      WITH CHECK (bucket_id='newsroom-media' AND public.is_bbk_editor());
    CREATE POLICY bbk_newsroom_media_editor_delete ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id='newsroom-media' AND public.is_bbk_editor());
    CREATE POLICY bbk_newsroom_media_backup_list ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id='newsroom-media'
        AND storage.allow_only_operation('object.list')
        AND (SELECT auth.uid()) IS NOT NULL
        AND COALESCE((SELECT auth.jwt()->'app_metadata'->>'bbk_storage_backup'),'false')='true'
        AND COALESCE((SELECT auth.jwt()->>'is_anonymous'),'true')='false'
      );
    RESET ROLE;
  `);
  await db.exec('SET ROLE service_role');
  const storageReady = (await db.query('SELECT public.bbk_storage_policy_ready() AS ready')).rows[0].ready;
  await db.exec('RESET ROLE');
  assert.equal(storageReady, true, 'production release readiness probe verifies all five reviewed Storage policies');

  await db.exec(`
    CREATE POLICY bbk_unexpected_extra_policy ON storage.objects
      FOR SELECT TO anon USING (true);
    SET ROLE service_role;
  `);
  const extraPolicyReady = (await db.query('SELECT public.bbk_storage_policy_ready() AS ready')).rows[0].ready;
  await db.exec('RESET ROLE');
  assert.equal(extraPolicyReady, false, 'readiness must fail closed when an unreviewed sixth Storage policy exists');
  await db.exec('DROP POLICY bbk_unexpected_extra_policy ON storage.objects');

  await db.exec(`
    INSERT INTO public.editorial_articles(id,slug,status,published_at,payload)
    VALUES ('prod-smoke','prod-smoke','published',pg_catalog.now(),
      '{"id":"prod-smoke","slug":"prod-smoke","title":"Smoke","summary":"Summary","body":"Public body","reporterName":"Meja Berita BBK","category":"berita-komuniti"}'::jsonb);
  `);
  const projected = (await db.query("SELECT payload FROM public.public_editorial_articles WHERE slug='prod-smoke'")).rows[0].payload;
  assert.equal(projected.body, 'Public body');
  assert.equal(projected.reporterName, 'Meja Berita BBK');
  console.log('PASS production baseline installs current RBAC, public projection/byline, complaints and homepage schema');
  console.log('PASS production baseline enables RLS on all public tables and keeps Storage ACL/policies untouched');
  console.log('PASS production baseline preserves future no-login BYPASSRLS backup-reader access to both private application schemas');
  console.log('PASS production baseline statically pins the audited RLS event-trigger preflight and excludes staging-only cleanup code');
} finally {
  await db.close();
}
