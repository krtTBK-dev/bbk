import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(new URL('../supabase/production/0001_bbk_editorial_production_baseline.sql', import.meta.url), 'utf8');
const followUpMigration = await readFile(new URL('../supabase/production/0002_bbk_current_portal_modules.sql', import.meta.url), 'utf8');
const indexMigration = await readFile(new URL('../supabase/production/0003_bbk_fk_supporting_indexes.sql', import.meta.url), 'utf8');
const businessDirectoryMigration = await readFile(new URL('../supabase/production/0008_bbk_business_directory.sql', import.meta.url), 'utf8');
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
assert.match(followUpMigration, /editorial_assignments/);
assert.match(followUpMigration, /editorial_analytics_events/);
assert.match(followUpMigration, /editorial_brand_settings/);
assert.match(followUpMigration, /editorial_calendar_events/);
assert.match(followUpMigration, /bbk_update_assigned_assignment/);
assert.match(followUpMigration, /editorial_homepage_layout_editor_read/);
assert.doesNotMatch(followUpMigration, /cleanup_editorial_staging|acceptance_fixture_restored|bootstrap_bbk_staging|editorial_staging_recovery_probe/i);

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
  await db.exec(followUpMigration);
  await db.exec(indexMigration);
  await db.exec(businessDirectoryMigration);

  for (const [table, index, column] of [
    ['editorial_assignments', 'editorial_assignments_created_by_idx', 'created_by'],
    ['editorial_brand_settings', 'editorial_brand_settings_updated_by_idx', 'updated_by'],
    ['editorial_calendar_events', 'editorial_calendar_events_created_by_idx', 'created_by'],
  ]) {
    const result = await db.query('SELECT indexdef FROM pg_catalog.pg_indexes WHERE schemaname = $1 AND tablename = $2 AND indexname = $3', ['public', table, index]);
    assert.equal(result.rows.length, 1, `production supporting index exists: ${index}`);
    assert.match(result.rows[0].indexdef, new RegExp(`ON public\\.${table} USING btree \\(${column}\\)`));
  }

  const requiredTables = [
    'editorial_roles','editorial_profiles','editorial_invitations','editorial_journalist_slots',
    'editorial_auth_outbox','editorial_role_audit','editorial_articles','editorial_reviews',
    'editorial_categories','editorial_site_content','editorial_media','editorial_complaints',
    'editorial_complaint_communications','editorial_complaint_notification_outbox','editorial_homepage_layout',
    'editorial_assignments','editorial_analytics_events','editorial_brand_settings','editorial_calendar_events',
    'business_categories','businesses','business_verification_audit',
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
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('anon','public.editorial_analytics_events','INSERT')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('anon','public.editorial_analytics_events','SELECT')")).rows[0].has_table_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('authenticated','public.editorial_analytics_events','SELECT')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('authenticated','public.editorial_assignments','SELECT')")).rows[0].has_table_privilege, true);
  for (const table of ['editorial_assignments','editorial_analytics_events','editorial_brand_settings','editorial_calendar_events']) {
    assert.equal((await db.query(`SELECT pg_catalog.has_table_privilege('service_role','public.${table}','SELECT')`)).rows[0].has_table_privilege, true, `service_role can verify the ${table} schema`);
  }
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('service_role','public.editorial_analytics_events','INSERT')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_column_privilege('anon','public.businesses','name','SELECT')")).rows[0].has_column_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_column_privilege('anon','public.businesses','contact_phone','SELECT')")).rows[0].has_column_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role','public.set_business_verification_status(uuid,text,uuid,boolean)','EXECUTE')")).rows[0].has_function_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated','public.set_business_verification_status(uuid,text,uuid,boolean)','EXECUTE')")).rows[0].has_function_privilege, false);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.business_categories")).rows[0].n, 12);


  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon','public.bbk_update_assigned_assignment(text,text)','EXECUTE')")).rows[0].has_function_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated','public.bbk_update_assigned_assignment(text,text)','EXECUTE')")).rows[0].has_function_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('authenticated','public.editorial_complaints','SELECT')")).rows[0].has_table_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_column_privilege('anon','public.editorial_brand_settings','published_payload','SELECT')")).rows[0].has_column_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_column_privilege('anon','public.editorial_brand_settings','draft_payload','SELECT')")).rows[0].has_column_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_column_privilege('anon','public.editorial_homepage_layout','published_payload','SELECT')")).rows[0].has_column_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_column_privilege('anon','public.editorial_homepage_layout','payload','SELECT')")).rows[0].has_column_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_column_privilege('anon','public.editorial_calendar_events','title','SELECT')")).rows[0].has_column_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_column_privilege('anon','public.editorial_calendar_events','created_by','SELECT')")).rows[0].has_column_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('anon','public.editorial_calendar_events','INSERT')")).rows[0].has_table_privilege, false);

  const manifest = (await db.query("SELECT id FROM public.editorial_install_manifest")).rows;
  assert.deepEqual(manifest, [{ id: 'bbk_editorial_production_baseline' }]);
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('authenticated','public.editorial_install_manifest','SELECT')")).rows[0].has_table_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated','public.bbk_editorial_install_ready()','EXECUTE')")).rows[0].has_function_privilege, true);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon','public.bbk_editorial_install_ready()','EXECUTE')")).rows[0].has_function_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role','public.bbk_editorial_install_ready()','EXECUTE')")).rows[0].has_function_privilege, false);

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
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon','public.claim_editorial_complaint_notification_outbox(bigint)','EXECUTE')")).rows[0].has_function_privilege, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated','public.claim_editorial_complaint_notification_outbox(bigint)','EXECUTE')")).rows[0].has_function_privilege, false);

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
    SELECT q.id,q.complaint_id,q.state,q.attempts,c.reference_number
    FROM public.editorial_complaint_notification_outbox q
    JOIN public.editorial_complaints c ON c.id=q.complaint_id
  `)).rows;
  assert.equal(queuedComplaint.length, 1, 'complaint insert creates exactly one outbox row');
  assert.equal(queuedComplaint[0].state, 'pending');
  assert.equal(queuedComplaint[0].attempts, 0);
  assert.match(queuedComplaint[0].reference_number, /^BBK-[0-9]{4}-[0-9]{8}$/);
  await db.exec(`
    SELECT pg_catalog.set_config('request.jwt.claim.role','service_role',false);
    SET ROLE service_role;
  `);
  const claimedComplaint = (await db.query(
    'SELECT public.claim_editorial_complaint_notification_outbox($1) AS claim',
    [queuedComplaint[0].id],
  )).rows[0].claim;
  await db.exec(`
    RESET ROLE;
    SELECT pg_catalog.set_config('request.jwt.claim.role','authenticated',false);
  `);
  assert.equal(claimedComplaint.outcome, 'claimed', 'service role can claim a pending complaint notification');
  assert.equal(claimedComplaint.row.state, 'processing');
  assert.equal(claimedComplaint.row.complaint_id, queuedComplaint[0].complaint_id);
  assert.equal((await db.query("SELECT state FROM public.editorial_complaint_notification_outbox")).rows[0].state, 'processing');

  await db.exec(`
    INSERT INTO auth.users(id,email,email_confirmed_at)
    VALUES
      ('11111111-1111-4111-8111-111111111111','wartawan@example.test',pg_catalog.now()),
      ('22222222-2222-4222-8222-222222222222','oranglain@example.test',pg_catalog.now()),
      ('33333333-3333-4333-8333-333333333333','editor@example.test',pg_catalog.now());
    INSERT INTO public.editorial_roles(user_id,role,status)
    VALUES
      ('11111111-1111-4111-8111-111111111111','journalist','active'),
      ('33333333-3333-4333-8333-333333333333','chief_editor','active');
    INSERT INTO public.editorial_assignments(id,assigned_to,payload)
    VALUES
      ('owned-assignment','11111111-1111-4111-8111-111111111111','{"status":"new"}'::jsonb),
      ('other-assignment','22222222-2222-4222-8222-222222222222','{"status":"new"}'::jsonb);
    INSERT INTO public.editorial_brand_settings(id,draft_payload,published_payload)
    VALUES ('global','{"draft":"private"}'::jsonb,'{"brand":"published"}'::jsonb);
    INSERT INTO public.editorial_homepage_layout(id,payload,published_payload)
    VALUES ('global','{"sections":[{"id":"draft"}]}'::jsonb,'{"sections":[{"id":"published"}]}'::jsonb);
    INSERT INTO public.editorial_calendar_events(title,starts_at,status)
    VALUES ('Acara awam ujian',pg_catalog.now(),'published');
    SELECT pg_catalog.set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
    SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","email":"wartawan@example.test","role":"authenticated"}',false);
  `);
  await db.exec('SET ROLE authenticated');
  const ownAssignment = (await db.query("SELECT public.bbk_update_assigned_assignment('owned-assignment','in_coverage') AS updated")).rows[0].updated;
  const otherAssignment = (await db.query("SELECT public.bbk_update_assigned_assignment('other-assignment','in_coverage') AS updated")).rows[0].updated;
  await db.exec('RESET ROLE');
  assert.equal(ownAssignment, true, 'active journalist can update only own assignment workflow status');
  assert.equal(otherAssignment, false, 'journalist cannot update another reporter assignment');
  assert.equal((await db.query("SELECT payload->>'status' AS status FROM public.editorial_assignments WHERE id='owned-assignment'")).rows[0].status, 'in_coverage');
  assert.equal((await db.query("SELECT payload->>'status' AS status FROM public.editorial_assignments WHERE id='other-assignment'")).rows[0].status, 'new');

  await db.exec(`
    SELECT pg_catalog.set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
    SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","email":"editor@example.test","role":"authenticated"}',false);
    SET ROLE authenticated;
  `);
  const editorDraftLayout = (await db.query("SELECT payload FROM public.editorial_homepage_layout WHERE id='global'")).rows;
  await db.exec('RESET ROLE');
  assert.equal(editorDraftLayout.length, 1, 'active editor can read the private homepage draft');

  await db.exec(`
    SELECT pg_catalog.set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
    SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","email":"wartawan@example.test","role":"authenticated"}',false);
    SET ROLE authenticated;
  `);
  const journalistDraftLayout = (await db.query("SELECT payload FROM public.editorial_homepage_layout WHERE id='global'")).rows;
  await db.exec('RESET ROLE');
  assert.equal(journalistDraftLayout.length, 0, 'journalists cannot read editor-only homepage draft');

  await db.exec('SET ROLE anon');
  const publicBrand = (await db.query("SELECT published_payload FROM public.editorial_brand_settings WHERE id='global'")).rows[0].published_payload;
  const publicLayout = (await db.query("SELECT published_payload FROM public.editorial_homepage_layout WHERE id='global'")).rows[0].published_payload;
  const publicEvents = (await db.query("SELECT title FROM public.editorial_calendar_events")).rows;
  await db.exec('RESET ROLE');
  assert.equal(publicBrand.brand, 'published', 'anonymous readers receive only the published brand identity');
  assert.equal(publicLayout.sections[0].id, 'published', 'anonymous readers receive only the published homepage layout');
  assert.deepEqual(publicEvents.map((item) => item.title), ['Acara awam ujian'], 'anonymous readers receive published calendar events');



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
  console.log('PASS production baseline plus follow-up installs current RBAC, public projection/byline, complaints and homepage schema');
  console.log('PASS assignments, analytics, brand identity, homepage layout and calendar policies/grants match the public/editorial boundary');
  console.log('PASS active journalist can update only an assignment assigned to their own Auth identity');
  console.log('PASS active editor can read homepage drafts while a journalist cannot');
  console.log('PASS anonymous reader can read published identity/layout/calendar, but cannot read draft/private columns');
  console.log('PASS production baseline enables RLS on all public tables and keeps Storage ACL/policies untouched');
  console.log('PASS complaint notification trigger enqueues atomically and service_role-only RPC claims a pending notification');
  console.log('PASS production baseline preserves future no-login BYPASSRLS backup-reader access to both private application schemas');
  console.log('PASS production baseline statically pins the audited RLS event-trigger preflight and excludes staging-only cleanup code');
} finally {
  await db.close();
}
