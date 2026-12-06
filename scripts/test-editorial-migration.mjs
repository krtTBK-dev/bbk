import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migrationPath = new URL('../supabase/candidates/0004_editorial_baseline_hardened.sql', import.meta.url);
const migration = await readFile(migrationPath, 'utf8');
assert.doesNotMatch(migration, /(?:GRANT|REVOKE)\b[^;]*?\bON\s+(?:TABLE\s+)?storage\.objects/i,
  'migration must never mutate ACLs owned by supabase_storage_admin');
assert.doesNotMatch(migration, /^\s*CREATE\s+POLICY\s+newsroom_media_/im,
  'Storage policies must be provisioned through the supported platform owner UI');
const rollback = await readFile(new URL('../supabase/candidates/0004_rollback_empty_baseline.sql', import.meta.url), 'utf8');
const storagePolicyInstaller = await readFile(new URL('../supabase/candidates/0004_storage_policies_dashboard.sql', import.meta.url), 'utf8');
assert.doesNotMatch(storagePolicyInstaller, /(?:GRANT|REVOKE)\b[^;]*?\bON\s+(?:TABLE\s+)?storage\.objects/i,
  'policy installer must not mutate Storage ACLs');
assert.doesNotMatch(storagePolicyInstaller, /^\s*SET\s+ROLE\b/im,
  'policy installer must not impersonate platform owner');
const rlsRemediation = await readFile(new URL('../supabase/candidates/rls_auto_enable_fail_closed.sql', import.meta.url), 'utf8');
const db = new PGlite();
const officialId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const strangerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const officialClaims = { sub: officialId, email: 'krtbukitkepayang@gmail.com', role: 'authenticated' };
const wrongEmailClaims = { sub: officialId, email: 'someone-else@example.test', role: 'authenticated' };
const strangerClaims = { sub: strangerId, email: 'someone-else@example.test', role: 'authenticated' };
const auditedRlsFunctionBody = `
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
`;

async function asRole(role, claims, fn) {
  await db.exec(`SET ROLE ${role}`);
  if (claims) {
    const json = JSON.stringify(claims).replaceAll("'", "''");
    const sub = claims.sub.replaceAll("'", "''");
    await db.exec(`SELECT pg_catalog.set_config('request.jwt.claims', '${json}', false); SELECT pg_catalog.set_config('request.jwt.claim.sub', '${sub}', false);`);
  }
  try { return await fn(); }
  finally {
    await db.exec('RESET ROLE; RESET request.jwt.claims; RESET request.jwt.claim.sub;');
  }
}

function article({ id, slug, status = 'draft', extra = {} }) {
  return {
    id, slug, title: `Title ${id}`, summary: 'Public summary', body: 'Public body', category: 'berita-komuniti',
    reporterId: 'private-reporter-id', reporterName: 'Reporter BBK', heroImage: '/public.jpg', imageCredit: 'Kredit rasmi',
    imageSourceUrl: 'https://private.example.test/original', additionalImages: [], coverageDate: '2026-12-01',
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', status,
    sources: 'PRIVATE SOURCE: confidential interview notes', publicSources: 'Dokumen awam KRT',
    editorFlags: ['INTERNAL FLAG'], assignmentId: 'private-assignment', reviewNote: 'PRIVATE REVIEW NOTE',
    recordDate: '2026-11-30', recordKind: 'aktiviti',
    recordMeta: { jenis: 'Aktiviti', tarikh: '2026-11-30', masa: '10:00', tempat: 'Dewan komuniti', penganjur: 'KRT', pengerusi: 'PRIVATE CHAIR', pencatat: 'PRIVATE CLERK', hadir: 'PRIVATE ATTENDEES', dokumen: '/private/minutes.pdf', extraInternal: 'PRIVATE' },
    ...extra,
  };
}

function review(id, articleId, action = 'edited') {
  return { id, articleId, editorName: 'Untrusted client-supplied name', action, note: 'Audit note', createdAt: '2000-01-01T00:00:00Z' };
}

async function rpcSave(articlePayload, reviewPayload) {
  return db.query('SELECT public.save_editorial_change($1::jsonb, $2::jsonb) AS article', [articlePayload, reviewPayload]);
}

async function rpcSiteContent(payload) {
  return db.query('SELECT public.save_editorial_site_content($1::jsonb) AS payload', [payload]);
}

// A matching pre-existing Storage bucket must not be adopted: rollback owns
// only resources that the reviewed baseline created itself.
const occupiedBucketDb = new PGlite();
try {
  await occupiedBucketDb.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL,
      file_size_limit bigint, allowed_mime_types text[],
      created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
    );
    INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    VALUES ('newsroom-media','newsroom-media',true,10485760,ARRAY['image/jpeg','image/png','image/webp','image/gif']);
  `);
  await assert.rejects(occupiedBucketDb.exec(migration), /newsroom-media bucket already exists/);
  console.log('PASS: migration refuses to adopt a pre-existing newsroom-media bucket');
} finally {
  await occupiedBucketDb.close();
}

// A pre-existing storage.objects policy can combine permissively with new
// policies, so the fresh-baseline migration must refuse that unknown state.
const occupiedStoragePolicyDb = new PGlite();
try {
  await occupiedStoragePolicyDb.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL,
      file_size_limit bigint, allowed_mime_types text[],
      created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
    );
    CREATE TABLE storage.objects (id uuid PRIMARY KEY, bucket_id text NOT NULL, name text NOT NULL);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY preexisting_storage_policy ON storage.objects FOR ALL TO authenticated USING (true) WITH CHECK (true);
  `);
  await assert.rejects(occupiedStoragePolicyDb.exec(migration), /Existing storage.objects policies found/);
  await occupiedStoragePolicyDb.exec('ROLLBACK');
  assert.equal((await occupiedStoragePolicyDb.query("SELECT pg_catalog.to_regclass('public.editorial_roles') IS NULL AS absent")).rows[0].absent, true);
  assert.equal((await occupiedStoragePolicyDb.query("SELECT count(*)::int AS n FROM storage.buckets WHERE id='newsroom-media'")).rows[0].n, 0);
  console.log('PASS: migration refuses unknown pre-existing storage.objects policies atomically');
} finally {
  await occupiedStoragePolicyDb.close();
}

const disabledStorageRlsDb = new PGlite();
try {
  await disabledStorageRlsDb.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL,
      file_size_limit bigint, allowed_mime_types text[], created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
    );
    CREATE TABLE storage.objects (id uuid PRIMARY KEY, bucket_id text NOT NULL, name text NOT NULL);
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated, service_role;
  `);
  await assert.rejects(disabledStorageRlsDb.exec(migration), /Storage RLS is not enabled/);
  await disabledStorageRlsDb.exec('ROLLBACK');
  assert.equal((await disabledStorageRlsDb.query("SELECT pg_catalog.to_regclass('public.editorial_roles') IS NULL AS absent")).rows[0].absent, true);
  assert.equal((await disabledStorageRlsDb.query("SELECT count(*)::int AS n FROM storage.buckets WHERE id='newsroom-media'")).rows[0].n, 0);
  console.log('PASS: migration fails atomically when platform Storage RLS is disabled');
} finally {
  await disabledStorageRlsDb.close();
}

// Local rehearsal of the fail-closed function replacement and ACL transaction.
const rlsAutoDb = new PGlite();
try {
  await rlsAutoDb.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$${auditedRlsFunctionBody}$function$;
    CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
      WHEN TAG IN ('CREATE TABLE','CREATE TABLE AS','SELECT INTO')
      EXECUTE FUNCTION public.rls_auto_enable();
    GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC, anon, authenticated, service_role;
    GRANT USAGE, CREATE ON SCHEMA public TO authenticated;
  `);
  const fixtureBodyHash = (await rlsAutoDb.query('SELECT pg_catalog.md5($1::text) AS hash', [auditedRlsFunctionBody])).rows[0].hash;
  assert.equal(fixtureBodyHash, 'c44fb229ea8a6b0afd04a0a33261c16c', 'test fixture matches the audited live function body');
  const alteredFunctionBody = auditedRlsFunctionBody.replace('enabled RLS on %', 'unexpected behavior on %');
  await rlsAutoDb.exec(`CREATE OR REPLACE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$${alteredFunctionBody}$function$;`);
  await assert.rejects(rlsAutoDb.exec(rlsRemediation), /Function body\/owner\/security\/search_path differs/);
  await rlsAutoDb.exec('ROLLBACK');
  await rlsAutoDb.exec(`CREATE OR REPLACE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$${auditedRlsFunctionBody}$function$;`);

  // Fault-inject the candidate replacement while its audited pre-state is still present.
  const failingProbeBody = rlsRemediation.replace(
    `      EXECUTE pg_catalog.format(
        'ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', 'public', v_relname
      );`,
    `      IF v_relname = 'rls_auto_enable_fail_probe' THEN
        RAISE EXCEPTION 'injected fail-closed test failure';
      END IF;
      EXECUTE pg_catalog.format(
        'ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', 'public', v_relname
      );`,
  );
  assert.notEqual(failingProbeBody, rlsRemediation, 'failure injection point must match candidate body');
  await rlsAutoDb.exec(failingProbeBody);
  await assert.rejects(
    rlsAutoDb.exec('CREATE TABLE public.rls_auto_enable_fail_probe(id integer)'),
    /injected fail-closed test failure/,
  );
  assert.equal((await rlsAutoDb.query("SELECT pg_catalog.to_regclass('public.rls_auto_enable_fail_probe') IS NULL AS absent")).rows[0].absent, true);
  console.log('PASS: injected RLS-operation failure propagates and aborts creation of the public table');
  await rlsAutoDb.exec(`CREATE OR REPLACE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$${auditedRlsFunctionBody}$function$;
    GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC, anon, authenticated, service_role;`);

  await rlsAutoDb.exec(rlsRemediation);
  const remediatedAcl = (await rlsAutoDb.query(`
    SELECT pg_catalog.has_function_privilege('postgres','public.rls_auto_enable()','EXECUTE') AS owner_exec,
           pg_catalog.has_function_privilege('anon','public.rls_auto_enable()','EXECUTE') AS anon_exec,
           pg_catalog.has_function_privilege('authenticated','public.rls_auto_enable()','EXECUTE') AS auth_exec,
           pg_catalog.has_function_privilege('service_role','public.rls_auto_enable()','EXECUTE') AS service_exec
  `)).rows[0];
  assert.deepEqual(remediatedAcl, { owner_exec: true, anon_exec: false, auth_exec: false, service_exec: false });
  await rlsAutoDb.exec('SET ROLE authenticated; CREATE TABLE public.rls_auto_enable_success_probe(id integer); RESET ROLE;');
  assert.equal((await rlsAutoDb.query("SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid='public.rls_auto_enable_success_probe'::regclass")).rows[0].relrowsecurity, true);
  console.log('PASS: fail-closed rls_auto_enable remediation verifies ACL and enables RLS for a successful public table DDL');

} finally {
  await rlsAutoDb.close();
}

try {
  // Minimal Supabase-compatible auth surface; the test database is an isolated
  // PGlite WASM PostgreSQL instance and has no production network connection.
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE ROLE supabase_storage_admin NOLOGIN;
    CREATE SCHEMA auth;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL,
      file_size_limit bigint, allowed_mime_types text[],
      created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
    );
    CREATE TABLE storage.objects (
      id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
      bucket_id text NOT NULL REFERENCES storage.buckets(id), name text NOT NULL,
      UNIQUE(bucket_id, name)
    );
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role, supabase_storage_admin;
    GRANT SELECT ON storage.buckets TO supabase_storage_admin;
    ALTER TABLE storage.objects OWNER TO supabase_storage_admin;
    SET ROLE supabase_storage_admin;
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated, service_role;
    RESET ROLE;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text NOT NULL, email_confirmed_at timestamptz);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
    $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
    INSERT INTO auth.users (id,email,email_confirmed_at) VALUES
      ('${officialId}','krtbukitkepayang@gmail.com',pg_catalog.now()),
      ('${strangerId}','someone-else@example.test',pg_catalog.now());
  `);
  const storageAclBefore = (await db.query(`
    SELECT (SELECT relation.relowner::regrole::text FROM pg_catalog.pg_class AS relation WHERE relation.oid = 'storage.objects'::regclass) AS storage_owner,
           pg_catalog.has_table_privilege('anon','storage.objects','SELECT') AS anon_select,
           pg_catalog.has_table_privilege('anon','storage.objects','INSERT') AS anon_insert,
           pg_catalog.has_table_privilege('anon','storage.objects','UPDATE') AS anon_update,
           pg_catalog.has_table_privilege('anon','storage.objects','DELETE') AS anon_delete,
           EXISTS (
             SELECT 1
               FROM pg_catalog.pg_class AS relation
               CROSS JOIN LATERAL pg_catalog.aclexplode(relation.relacl) AS acl
               JOIN pg_catalog.pg_roles AS grantor ON grantor.oid = acl.grantor
              WHERE relation.oid = 'storage.objects'::regclass
                AND acl.grantee = 'anon'::regrole
                AND acl.privilege_type = 'INSERT'
                AND grantor.rolname = 'supabase_storage_admin'
           ) AS anon_insert_granted_by_storage_owner
  `)).rows[0];
  assert.deepEqual(storageAclBefore, {
    storage_owner: 'supabase_storage_admin',
    anon_select: true, anon_insert: true, anon_update: true, anon_delete: true,
    anon_insert_granted_by_storage_owner: true,
  }, 'fixture matches platform-owned storage.objects grants observed in production');
  const storageServicePrivilegesBefore = (await db.query(`
    SELECT pg_catalog.has_table_privilege('service_role','storage.objects','SELECT') AS select,
           pg_catalog.has_table_privilege('service_role','storage.objects','INSERT') AS insert,
           pg_catalog.has_table_privilege('service_role','storage.objects','UPDATE') AS update,
           pg_catalog.has_table_privilege('service_role','storage.objects','DELETE') AS delete
  `)).rows[0];
  await db.exec(migration);
  await db.exec(`INSERT INTO public.editorial_roles(user_id,role) VALUES ('${officialId}','chief_editor')`);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_catalog.pg_policy WHERE polrelid='storage.objects'::regclass")).rows[0].n, 0,
    'migration leaves platform-owned policies untouched');
  await asRole('anon', null, async () => {
    await assert.rejects(db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('newsroom-media','pre-policy-anon.png')"), /row-level security policy/);
  });
  console.log('PASS: migration commits fail-closed with platform RLS enabled and no Storage policies');

  // The supported platform step is represented by the owner executing the
  // exact companion policy script after the baseline creates its guard helper.
  await db.exec('SET ROLE supabase_storage_admin');
  await db.exec(storagePolicyInstaller);
  await db.exec('RESET ROLE');

  // Function ownership, fixed search path, and execute ACLs.
  const functionSecurity = await db.query(`
    SELECT p.proowner::regrole::text AS owner, p.prosecdef AS security_definer,
           p.proconfig AS config,
           pg_catalog.has_function_privilege('anon','public.save_editorial_change(jsonb,jsonb)','EXECUTE') AS anon_exec,
           pg_catalog.has_function_privilege('authenticated','public.save_editorial_change(jsonb,jsonb)','EXECUTE') AS auth_exec,
           pg_catalog.has_function_privilege('service_role','public.save_editorial_change(jsonb,jsonb)','EXECUTE') AS service_exec,
           pg_catalog.has_function_privilege('anon','public.is_bbk_chief_editor()','EXECUTE') AS anon_helper_exec
    FROM pg_catalog.pg_proc p
    WHERE p.oid='public.save_editorial_change(jsonb,jsonb)'::regprocedure
  `);
  assert.equal(functionSecurity.rows[0].owner, 'postgres');
  assert.equal(functionSecurity.rows[0].security_definer, true);
  assert.deepEqual(functionSecurity.rows[0].config, ['search_path=pg_catalog']);
  assert.equal(functionSecurity.rows[0].anon_exec, false);
  assert.equal(functionSecurity.rows[0].auth_exec, true);
  assert.equal(functionSecurity.rows[0].service_exec, false);
  assert.equal(functionSecurity.rows[0].anon_helper_exec, false);
  const definerFunctions = await db.query(`
    SELECT p.proname, p.proowner::regrole::text AS owner, p.prosecdef,
           p.proconfig,
           pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
           pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
           pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_exec
      FROM pg_catalog.pg_proc p
     WHERE p.proname = ANY(ARRAY['is_bbk_chief_editor','save_editorial_change','delete_editorial_article','save_editorial_site_content'])
       AND p.pronamespace = 'public'::regnamespace
  `);
  assert.equal(definerFunctions.rows.length, 4);
  for (const fn of definerFunctions.rows) {
    assert.equal(fn.owner, 'postgres', `${fn.proname} owner`);
    assert.equal(fn.prosecdef, true, `${fn.proname} SECURITY DEFINER`);
    assert.deepEqual(fn.proconfig, ['search_path=pg_catalog'], `${fn.proname} fixed search_path`);
    assert.equal(fn.anon_exec, false, `${fn.proname} anon EXECUTE`);
    assert.equal(fn.auth_exec, true, `${fn.proname} authenticated EXECUTE`);
    assert.equal(fn.service_exec, false, `${fn.proname} service EXECUTE`);
  }
  assert.equal((await db.query("SELECT pg_catalog.to_regprocedure('public.rls_auto_enable()') IS NULL AS absent")).rows[0].absent, true);
  const storagePolicyCount = await db.query("SELECT count(*)::int AS n FROM pg_catalog.pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'newsroom_media_%'");
  assert.equal(storagePolicyCount.rows[0].n, 4, 'platform-owned role creates Storage policies after the SQL migration');
  const storageAclAfter = (await db.query(`
    SELECT pg_catalog.has_table_privilege('anon','storage.objects','SELECT') AS anon_select,
           pg_catalog.has_table_privilege('anon','storage.objects','INSERT') AS anon_insert,
           pg_catalog.has_table_privilege('anon','storage.objects','UPDATE') AS anon_update,
           pg_catalog.has_table_privilege('anon','storage.objects','DELETE') AS anon_delete,
           pg_catalog.has_table_privilege('authenticated','storage.objects','SELECT') AS auth_select,
           pg_catalog.has_table_privilege('authenticated','storage.objects','INSERT') AS auth_insert,
           pg_catalog.has_table_privilege('authenticated','storage.objects','UPDATE') AS auth_update,
           pg_catalog.has_table_privilege('authenticated','storage.objects','DELETE') AS auth_delete
  `)).rows[0];
  assert.deepEqual(storageAclAfter, {
    anon_select: true, anon_insert: true, anon_update: true, anon_delete: true,
    auth_select: true, auth_insert: true, auth_update: true, auth_delete: true,
  }, 'platform ACLs are preserved; RLS policies, not ACL revocation, enforce anon read-only access');
  const ownerGrantStillPresent = (await db.query(`
    SELECT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class AS relation
      CROSS JOIN LATERAL pg_catalog.aclexplode(relation.relacl) AS acl
      JOIN pg_catalog.pg_roles AS grantor ON grantor.oid = acl.grantor
      WHERE relation.oid = 'storage.objects'::regclass
        AND acl.grantee = 'anon'::regrole
        AND acl.privilege_type = 'INSERT'
        AND grantor.rolname = 'supabase_storage_admin'
    ) AS preserved
  `)).rows[0];
  assert.equal(ownerGrantStillPresent.preserved, true, 'the platform-owned ACL is deliberately preserved');
  console.log('PASS: Storage grants owned by supabase_storage_admin remain intact; RLS policy setup is delegated to the platform owner');
  const storageServicePrivilegesAfter = (await db.query(`
    SELECT pg_catalog.has_table_privilege('service_role','storage.objects','SELECT') AS select,
           pg_catalog.has_table_privilege('service_role','storage.objects','INSERT') AS insert,
           pg_catalog.has_table_privilege('service_role','storage.objects','UPDATE') AS update,
           pg_catalog.has_table_privilege('service_role','storage.objects','DELETE') AS delete
  `)).rows[0];
  assert.deepEqual(storageServicePrivilegesAfter, storageServicePrivilegesBefore, 'migration must not alter service_role Storage ACL');
  assert.deepEqual((await db.query("SELECT public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id='newsroom-media'")).rows[0], {
    public: true, file_size_limit: 10485760, allowed_mime_types: ['image/jpeg','image/png','image/webp','image/gif'],
  });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_install_manifest WHERE storage_bucket_created_at = (SELECT created_at FROM storage.buckets WHERE id='newsroom-media')")).rows[0].n, 1);

  // Table ACL/RLS matrix: anon sees only the public view; authenticated is
  // default-deny until the exact email AND role both match.
  const acl = await db.query(`
    SELECT pg_catalog.has_table_privilege('anon','public.editorial_articles','SELECT') AS anon_article_select,
           pg_catalog.has_table_privilege('anon','public.editorial_categories','SELECT') AS anon_categories_select,
           pg_catalog.has_table_privilege('authenticated','public.editorial_categories','INSERT') AS auth_categories_insert,
           pg_catalog.has_table_privilege('anon','public.public_editorial_categories','SELECT') AS anon_categories_view_select,
           pg_catalog.has_table_privilege('authenticated','public.editorial_articles','SELECT') AS auth_article_select,
           pg_catalog.has_table_privilege('authenticated','public.editorial_articles','INSERT') AS auth_article_insert,
           pg_catalog.has_table_privilege('authenticated','public.editorial_articles','UPDATE') AS auth_article_update,
           pg_catalog.has_table_privilege('authenticated','public.editorial_reviews','INSERT') AS auth_review_insert,
           pg_catalog.has_table_privilege('anon','public.public_editorial_articles','SELECT') AS anon_view_select
  `);
  assert.deepEqual(acl.rows[0], {
    anon_article_select: false, anon_categories_select: false, auth_categories_insert: false,
    anon_categories_view_select: true, auth_article_select: true, auth_article_insert: false,
    auth_article_update: false, auth_review_insert: false, anon_view_select: true,
  });
  const schemaAcl = await db.query(`
    SELECT pg_catalog.has_schema_privilege('anon','public','USAGE') AS anon_usage,
           pg_catalog.has_schema_privilege('anon','public','CREATE') AS anon_create,
           pg_catalog.has_schema_privilege('authenticated','public','USAGE') AS auth_usage,
           pg_catalog.has_schema_privilege('authenticated','public','CREATE') AS auth_create,
           pg_catalog.has_schema_privilege('service_role','public','CREATE') AS service_create
  `);
  assert.deepEqual(schemaAcl.rows[0], { anon_usage: true, anon_create: false, auth_usage: true, auth_create: false, service_create: false });
  assert.equal((await db.query("SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid='public.editorial_articles'::regclass")).rows[0].relrowsecurity, true);
  assert.equal((await db.query("SELECT relowner::regrole::text AS owner FROM pg_catalog.pg_class WHERE oid='public.public_editorial_articles'::regclass")).rows[0].owner, 'postgres');

  await asRole('anon', null, async () => {
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.public_editorial_articles')).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.public_editorial_categories WHERE active IS TRUE')).rows[0].n, 11);
    await assert.rejects(db.query('SELECT * FROM public.editorial_articles'), /permission denied/);
    await assert.rejects(db.query('SELECT * FROM public.editorial_categories'), /permission denied/);
    await assert.rejects(db.query("SELECT public.save_editorial_category('{}'::jsonb)"), /permission denied/);
    await assert.rejects(db.query('SELECT * FROM public.editorial_site_content'), /permission denied/);
    await assert.rejects(db.query("SELECT public.save_editorial_change('{}'::jsonb,'{}'::jsonb)"), /permission denied/);
  });

  await asRole('authenticated', strangerClaims, async () => {
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_roles')).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_categories')).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_articles')).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_reviews')).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_site_content')).rows[0].n, 0);
    await assert.rejects(db.query("SELECT public.save_editorial_change('{}'::jsonb,'{}'::jsonb)"), /Ketua Editor diperlukan/);
    await assert.rejects(db.query("SELECT public.save_editorial_category('{}'::jsonb)"), /Ketua Editor diperlukan/);
  });

  // Correct UUID but wrong signed email or unconfirmed email is not a Chief Editor.
  await asRole('authenticated', wrongEmailClaims, async () => {
    assert.equal((await db.query('SELECT public.is_bbk_chief_editor() AS allowed')).rows[0].allowed, false);
    await assert.rejects(db.query("SELECT public.save_editorial_change('{}'::jsonb,'{}'::jsonb)"), /Ketua Editor diperlukan/);
  });
  await db.query(`UPDATE auth.users SET email_confirmed_at = NULL WHERE id = '${officialId}'`);
  await asRole('authenticated', officialClaims, async () => {
    assert.equal((await db.query('SELECT public.is_bbk_chief_editor() AS allowed')).rows[0].allowed, false);
    await assert.rejects(db.query("SELECT public.save_editorial_change('{}'::jsonb,'{}'::jsonb)"), /Ketua Editor diperlukan/);
  });
  await db.query(`UPDATE auth.users SET email_confirmed_at = pg_catalog.now() WHERE id = '${officialId}'`);

  await asRole('authenticated', officialClaims, async () => {
    const category = { id: 'custom-category', name: 'Liputan Khas Ujian', slug: 'liputan-khas-ujian', description: 'Kategori ujian persistensi.', active: true, sortOrder: 900 };
    const created = await db.query('SELECT public.save_editorial_category($1::jsonb) AS category', [category]);
    assert.equal(created.rows[0].category.slug, category.slug);
    const updated = await db.query('SELECT public.save_editorial_category($1::jsonb) AS category', [{ ...category, name: 'Liputan Ujian Dikemas Kini' }]);
    assert.equal(updated.rows[0].category.name, 'Liputan Ujian Dikemas Kini');
    const deactivated = await db.query('SELECT public.deactivate_editorial_category($1) AS category', [category.id]);
    assert.equal(deactivated.rows[0].category.active, false);
    const missing = await db.query('SELECT public.deactivate_editorial_category($1) AS category', ['category-does-not-exist']);
    assert.equal(missing.rows[0].category, null, 'API can map an absent category to HTTP 404 rather than reporting success');
  });
  const categoryRows = await db.query("SELECT name, active FROM public.public_editorial_categories WHERE slug = 'liputan-khas-ujian'");
  assert.equal(categoryRows.rows.length, 0, 'inactive categories must not appear in public view');
  await asRole('authenticated', officialClaims, async () => {
    const internalCategory = await db.query("SELECT name, active FROM public.editorial_categories WHERE slug = 'liputan-khas-ujian'");
    assert.equal(internalCategory.rows[0].name, 'Liputan Ujian Dikemas Kini');
    assert.equal(internalCategory.rows[0].active, false, 'Chief Editor retains access to inactive category');
  });
  console.log('PASS: inactive category hidden from public view but visible to Chief Editor');

  const first = article({ id: 'article-atomic-1', slug: 'atomic-1' });
  const firstReview = review('review-atomic-1', first.id);
  await asRole('authenticated', officialClaims, async () => {
    assert.equal((await db.query('SELECT public.is_bbk_chief_editor() AS allowed')).rows[0].allowed, true);
    const saved = await rpcSave(first, firstReview);
    assert.equal(saved.rows[0].article.title, first.title);
    assert.equal(typeof saved.rows[0].article.updatedAt, 'string');
    assert.notEqual(saved.rows[0].article.updatedAt, first.updatedAt);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_articles')).rows[0].n, 1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_reviews')).rows[0].n, 1);
    assert.equal((await db.query('SELECT payload->>\'editorName\' AS name FROM public.editorial_reviews')).rows[0].name, 'Ketua Editor');

    // Direct article mutation and standalone review insertion are denied even
    // to the Chief Editor; edits must use the single-transaction function.
    await assert.rejects(db.query("UPDATE public.editorial_articles SET status='archived' WHERE id='article-atomic-1'"), /permission denied/);
    await assert.rejects(db.query(`INSERT INTO public.editorial_reviews(id,article_id,editor_user_id,payload) VALUES ('direct','article-atomic-1','${officialId}','{}')`), /permission denied/);

    // Deliberately duplicate the review primary key after the RPC has upserted
    // the changed article. The entire function statement must roll back.
    const changed = { ...first, title: 'SHOULD ROLL BACK' };
    await assert.rejects(rpcSave(changed, firstReview), /duplicate key value/);
    const afterFailure = await db.query("SELECT payload->>'title' AS title FROM public.editorial_articles WHERE id='article-atomic-1'");
    assert.equal(afterFailure.rows[0].title, first.title);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_reviews')).rows[0].n, 1);

    // A valid public publish record includes deliberately sensitive keys; the
    // view must return only approved top-level and nested metadata fields.
    const publicArticle = article({
      id: 'article-public-1', slug: 'public-1', status: 'published',
      extra: {
        publishedAt: new Date().toISOString(), title: 'Approved public title', contentLabel: 'kajian-sumber-awam',
        heroImage: { url: '/private.jpg', imageSourceUrl: 'PRIVATE', notes: 'PRIVATE' },
        additionalImages: ['/public-additional.jpg', { url: '/private-additional.jpg', imageSourceUrl: 'PRIVATE', sourceNotes: 'PRIVATE' }, ['/nested/private.jpg']],
        publicSources: { label: 'Public source', sourceNotes: 'PRIVATE', internal: { notes: 'PRIVATE' } },
        imageCaptions: ['Caption awam', { text: 'PRIVATE', notes: 'PRIVATE' }, ['PRIVATE']],
        quote: { text: 'Petikan awam', speaker: 'Wakil', designation: { title: 'PRIVATE', notes: 'PRIVATE' }, sourceNotes: 'PRIVATE', nested: { imageSourceUrl: 'PRIVATE' } },
      },
    });
    await rpcSave(publicArticle, review('review-public-1', publicArticle.id, 'published'));
    const sanitizedProjection = (await db.query("SELECT payload FROM public.public_editorial_articles WHERE slug='public-1'")).rows[0].payload;
    assert.equal(Object.hasOwn(sanitizedProjection, 'heroImage'), false, 'object-valued heroImage must be omitted');
    assert.deepEqual(sanitizedProjection.additionalImages, ['/public-additional.jpg']);
    assert.equal(Object.hasOwn(sanitizedProjection, 'publicSources'), false, 'object-valued publicSources must be omitted');
    assert.deepEqual(sanitizedProjection.imageCaptions, ['Caption awam']);
    assert.deepEqual(sanitizedProjection.quote, { text: 'Petikan awam', speaker: 'Wakil' });
    assert.doesNotMatch(JSON.stringify(sanitizedProjection), /PRIVATE|imageSourceUrl|sourceNotes/);

    const safePublicArticle = {
      ...publicArticle,
      heroImage: '/public-hero.jpg',
      additionalImages: ['/public-additional.jpg'],
      publicSources: 'Dokumen awam KRT',
      imageCaptions: ['Kapsyen awam'],
      quote: { text: 'Kenyataan awam', speaker: 'Wakil KRT', designation: 'Jurucakap' },
    };
    await rpcSave(safePublicArticle, review('review-public-safe', publicArticle.id, 'edited'));
    const allowlistedProjection = (await db.query("SELECT payload FROM public.public_editorial_articles WHERE slug='public-1'")).rows[0].payload;
    assert.equal(allowlistedProjection.heroImage, '/public-hero.jpg');
    assert.deepEqual(allowlistedProjection.additionalImages, ['/public-additional.jpg']);
    assert.equal(allowlistedProjection.publicSources, 'Dokumen awam KRT');
    assert.deepEqual(allowlistedProjection.imageCaptions, ['Kapsyen awam']);
    assert.deepEqual(allowlistedProjection.quote, { text: 'Kenyataan awam', speaker: 'Wakil KRT', designation: 'Jurucakap' });

    const unpublished = { ...safePublicArticle, status: 'draft', publishedAt: undefined };
    await rpcSave(unpublished, review('review-unpublish', publicArticle.id, 'edited'));
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.public_editorial_articles WHERE slug='public-1'")).rows[0].n, 0);
    const scheduled = { ...unpublished, status: 'scheduled', scheduledAt: '2099-01-01T00:00:00Z' };
    await rpcSave(scheduled, review('review-schedule', publicArticle.id, 'scheduled'));
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.public_editorial_articles WHERE slug='public-1'")).rows[0].n, 0);
    const republished = { ...scheduled, status: 'published', publishedAt: new Date().toISOString() };
    await rpcSave(republished, review('review-republish', publicArticle.id, 'published'));
  });

  // Another authenticated account attempts to edit an existing article it does not own.
  await asRole('authenticated', strangerClaims, async () => {
    const unauthorizedArticle = { ...first, title: 'UNAUTHORIZED CHANGE' };
    await assert.rejects(rpcSave(unauthorizedArticle, review('review-stranger', first.id)), /Ketua Editor diperlukan/);
  });
  const unchanged = await db.query("SELECT payload->>'title' AS title FROM public.editorial_articles WHERE id='article-atomic-1'");
  assert.equal(unchanged.rows[0].title, first.title);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_reviews WHERE id='review-stranger'")).rows[0].n, 0);

  // Site settings and announcements are persisted only by the guarded RPC.
  const sitePayload = {
    settings: {
      editorName: 'Ketua Editor', organizationVerified: false,
      facebookUrl: 'https://facebook.com/krttbk', instagramUrl: '',
      whatsappUrl: '', contactEmail: 'krtbukitkepayang@gmail.com',
    },
    announcements: [
      { id: 'announcement-active', text: 'Pengumuman umum', active: true, priority: 'important', createdAt: '2026-12-05T00:00:00Z' },
      { id: 'announcement-hidden', text: 'PRIVATE HIDDEN', active: false, priority: 'urgent', createdAt: '2026-12-05T00:00:00Z' },
    ],
  };
  await asRole('authenticated', strangerClaims, async () => {
    await assert.rejects(rpcSiteContent(sitePayload), /Ketua Editor diperlukan/);
    await assert.rejects(db.query("UPDATE public.editorial_site_content SET payload='{}'::jsonb"), /permission denied/);
  });
  await db.exec("CREATE FUNCTION public.reject_delete_review() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.payload->>'action' = 'deleted' THEN RAISE EXCEPTION 'forced audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_delete_review BEFORE INSERT ON public.editorial_reviews FOR EACH ROW EXECUTE FUNCTION public.reject_delete_review()");
  await asRole('authenticated', officialClaims, async () => {
    await assert.rejects(db.query("SELECT public.delete_editorial_article($1, $2)", ['article-atomic-1', 'Ujian rollback audit delete']), /forced audit failure/);
    assert.equal((await db.query("SELECT deleted_at IS NULL AS active FROM public.editorial_articles WHERE id='article-atomic-1'")).rows[0].active, true);
  });
  await db.exec('DROP TRIGGER reject_delete_review ON public.editorial_reviews; DROP FUNCTION public.reject_delete_review()');
  await asRole('authenticated', officialClaims, async () => {
    await assert.rejects(rpcSiteContent({ ...sitePayload, settings: { ...sitePayload.settings, organizationVerified: true } }), /Pengesahan organisasi dikawal/);
    await assert.rejects(rpcSiteContent({ ...sitePayload, unexpected: true }), /Kunci tetapan tidak dibenarkan/);
    await assert.rejects(rpcSiteContent({ ...sitePayload, announcements: [{ id: 'bad', text: 'bad', active: true, createdAt: 'now' }] }), /Senarai pengumuman tidak sah/);
    const created = await rpcSiteContent(sitePayload);
    assert.equal(created.rows[0].payload.announcements.length, 2);
    const hiddenPayload = {
      ...sitePayload,
      announcements: sitePayload.announcements.map((item) => item.id === 'announcement-active' ? { ...item, active: false } : item),
    };
    await rpcSiteContent(hiddenPayload);
    const toggled = await db.query("SELECT payload FROM public.editorial_site_content WHERE id='global'");
    assert.equal(toggled.rows[0].payload.announcements.find((item) => item.id === 'announcement-active').active, false);
    const restoredPayload = {
      ...hiddenPayload,
      announcements: hiddenPayload.announcements.map((item) => item.id === 'announcement-active' ? { ...item, active: true } : item),
    };
    await rpcSiteContent(restoredPayload);
    const deletedPayload = {
      ...restoredPayload,
      announcements: restoredPayload.announcements.filter((item) => item.id !== 'announcement-hidden'),
    };
    await rpcSiteContent(deletedPayload);
    const afterDelete = await db.query("SELECT payload FROM public.editorial_site_content WHERE id='global'");
    assert.deepEqual(afterDelete.rows[0].payload.announcements.map((item) => item.id), ['announcement-active']);
    assert.equal(afterDelete.rows[0].payload.announcements[0].active, true);
    await db.query("SELECT public.delete_editorial_article($1, $2)", ['article-atomic-1', 'Draf ujian dibuang untuk ujian acceptance']);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_articles WHERE id='article-atomic-1' AND deleted_at IS NOT NULL")).rows[0].n, 1);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_reviews WHERE payload->>'action'='deleted'")).rows[0].n, 1);
    await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('newsroom-media','editorial/test.png')");
  });
  await asRole('anon', null, async () => {
    const site = await db.query('SELECT payload FROM public.public_site_content');
    assert.equal(site.rows[0].payload.announcements.length, 1);
    assert.equal(site.rows[0].payload.announcements[0].text, 'Pengumuman umum');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM storage.objects WHERE bucket_id='newsroom-media'")).rows[0].n, 1);
    await assert.rejects(db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('newsroom-media','anonymous.png')"), /row-level security policy/);
    assert.equal((await db.query("UPDATE storage.objects SET name='anonymous-update.png' WHERE name='editorial/test.png' RETURNING id")).rows.length, 0);
    assert.equal((await db.query("DELETE FROM storage.objects WHERE name='editorial/test.png' RETURNING id")).rows.length, 0);
  });
  await asRole('authenticated', strangerClaims, async () => {
    assert.equal((await db.query("SELECT count(*)::int AS n FROM storage.objects WHERE bucket_id='newsroom-media'")).rows[0].n, 1, 'public-read policy applies to authenticated non-editor too');
    await assert.rejects(db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('newsroom-media','stranger.png')"), /row-level security policy/);
    assert.equal((await db.query("UPDATE storage.objects SET name='stranger-update.png' WHERE name='editorial/test.png' RETURNING id")).rows.length, 0);
    assert.equal((await db.query("DELETE FROM storage.objects WHERE name='editorial/test.png' RETURNING id")).rows.length, 0);
  });
  await asRole('authenticated', officialClaims, async () => {
    await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('newsroom-media','editorial/chief-editor-upload.png')");
    const updated = await db.query("UPDATE storage.objects SET name='editorial/updated.png' WHERE name='editorial/test.png' RETURNING name");
    assert.equal(updated.rows[0].name, 'editorial/updated.png');
    const deleted = await db.query("DELETE FROM storage.objects WHERE name='editorial/updated.png' RETURNING id");
    assert.equal(deleted.rows.length, 1);
  });
  await asRole('service_role', null, async () => {
    await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('newsroom-media','editorial/service-upload.png')");
    const updated = await db.query("UPDATE storage.objects SET name='editorial/service-updated.png' WHERE name='editorial/service-upload.png' RETURNING name");
    assert.equal(updated.rows[0].name, 'editorial/service-updated.png');
    assert.equal((await db.query("DELETE FROM storage.objects WHERE name='editorial/service-updated.png' RETURNING id")).rows.length, 1);
  });
  console.log('PASS: portal settings persist; announcement add/toggle/delete round-trip through guarded RPC; inactive notices are filtered publicly');
  console.log('PASS: delete RPC soft-deletes article and atomically records review; audit failure rolls back soft-delete');
  console.log('PASS: Storage ACL/RLS matrix — anon read-only; authenticated non-editor read-only; Chief Editor insert/update/delete');

  await asRole('anon', null, async () => {
    const publicRow = await db.query("SELECT payload FROM public.public_editorial_articles WHERE slug='public-1'");
    assert.equal(publicRow.rows.length, 1);
    const p = publicRow.rows[0].payload;
    for (const key of ['sources','imageSourceUrl','reporterId','assignmentId','editorFlags','reviewNote','scheduledAt']) assert.equal(Object.hasOwn(p, key), false, `private field leaked: ${key}`);
    assert.equal(p.publicSources, 'Dokumen awam KRT');
    assert.equal(p.contentLabel, 'kajian-sumber-awam');
    assert.deepEqual(Object.keys(p.recordMeta).sort(), ['jenis','masa','penganjur','tarikh','tempat']);
    for (const key of ['pengerusi','pencatat','hadir','dokumen','extraInternal']) assert.equal(Object.hasOwn(p.recordMeta, key), false, `private recordMeta leaked: ${key}`);
    await assert.rejects(db.query("UPDATE public.editorial_articles SET payload='{}'::jsonb WHERE id='article-public-1'"), /permission denied/);
  });

  await asRole('authenticated', officialClaims, async () => {
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_articles')).rows[0].n, 2);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_reviews')).rows[0].n, 7);
  });

  console.log('PASS: candidate migration applies in isolated PGlite PostgreSQL');
  console.log('PASS: function owner/search_path/SECURITY DEFINER/EXECUTE ACL and public schema privileges');
  console.log('PASS: anon, authenticated-non-editor, email-mismatch, Chief Editor RLS/ACL');
  console.log('PASS: direct table writes denied; other authenticated user cannot alter editor article');
  console.log('PASS: article+review RPC is atomic on review failure');
  console.log('PASS: publish → unpublish → schedule → republish updates persistence and public projection');
  console.log('PASS: public projection excludes internal fields, sanitizes recordMeta, and strips nested JSON keys from media/source/caption/quote fields');

  await assert.rejects(db.exec(rollback), /Editorial data exists; destructive rollback refused/);
  await db.exec('ROLLBACK');
  assert.notEqual((await db.query("SELECT pg_catalog.to_regclass('public.editorial_articles') IS NOT NULL AS present")).rows[0].present, false);
  await db.exec('DELETE FROM public.editorial_reviews; DELETE FROM public.editorial_media; DELETE FROM public.editorial_articles; DELETE FROM public.editorial_categories WHERE id = \'custom-category\'; DELETE FROM storage.objects;');
  await db.query(`UPDATE public.editorial_site_content SET payload = $1::jsonb`, [JSON.stringify({
    settings: { editorName: 'Ketua Editor', organizationVerified: false, facebookUrl: 'https://www.facebook.com/krttbk', instagramUrl: '', whatsappUrl: '', contactEmail: 'krtbukitkepayang@gmail.com' },
    announcements: [],
  })]);
  await assert.rejects(db.exec(rollback), /Storage policies are platform-managed/);
  await db.exec('ROLLBACK');
  await db.exec(`
    SET ROLE supabase_storage_admin;
    DROP POLICY newsroom_media_public_read ON storage.objects;
    DROP POLICY newsroom_media_chief_editor_insert ON storage.objects;
    DROP POLICY newsroom_media_chief_editor_update ON storage.objects;
    DROP POLICY newsroom_media_chief_editor_delete ON storage.objects;
    RESET ROLE;
  `);
  await db.exec(rollback);
  assert.equal((await db.query("SELECT pg_catalog.to_regclass('public.editorial_articles') IS NULL AS gone")).rows[0].gone, true);
  assert.equal((await db.query("SELECT pg_catalog.to_regclass('public.editorial_install_manifest') IS NULL AS gone")).rows[0].gone, true);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM auth.users')).rows[0].n, 2);
  const anonStoragePrivilegesAfterRollback = (await db.query(`
    SELECT pg_catalog.has_table_privilege('anon','storage.objects','SELECT') AS can_select,
           pg_catalog.has_table_privilege('anon','storage.objects','INSERT') AS can_insert,
           pg_catalog.has_table_privilege('anon','storage.objects','UPDATE') AS can_update,
           pg_catalog.has_table_privilege('anon','storage.objects','DELETE') AS can_delete
  `)).rows[0];
  assert.deepEqual(anonStoragePrivilegesAfterRollback, { can_select: true, can_insert: true, can_update: true, can_delete: true },
    'rollback leaves platform-owned ACLs unchanged; no policies remain so RLS denies access');
  console.log('PASS: rollback preserves platform Storage ACLs and refuses until dashboard-managed policies are removed');

  // Reinstall in the isolated PGlite instance to exercise fail-closed rollback paths.
  await db.exec(migration);
  await db.exec(`INSERT INTO public.editorial_roles(user_id, role) VALUES ('${officialId}','chief_editor')`);
  await db.exec('SET ROLE supabase_storage_admin');
  await db.exec(storagePolicyInstaller);
  await db.exec('RESET ROLE');
  await assert.rejects(db.exec(rollback), /Storage policies are platform-managed/);
  await db.exec('ROLLBACK');
  console.log('PASS: rollback refuses to modify Supabase-owned Storage policies');
  await db.exec(`
    SET ROLE supabase_storage_admin;
    DROP POLICY newsroom_media_public_read ON storage.objects;
    DROP POLICY newsroom_media_chief_editor_insert ON storage.objects;
    DROP POLICY newsroom_media_chief_editor_update ON storage.objects;
    DROP POLICY newsroom_media_chief_editor_delete ON storage.objects;
    RESET ROLE;
  `);

  const ownedBucketCreatedAt = (await db.query("SELECT storage_bucket_created_at FROM public.editorial_install_manifest WHERE id='0004_editorial_baseline_hardened'")).rows[0].storage_bucket_created_at;
  await db.query("DELETE FROM storage.buckets WHERE id='newsroom-media'");
  await db.query(`INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types,created_at)
    VALUES ('newsroom-media','newsroom-media',true,10485760,ARRAY['image/jpeg','image/png','image/webp','image/gif'], $1::timestamptz + interval '1 second')`, [ownedBucketCreatedAt]);
  await assert.rejects(db.exec(rollback), /Storage bucket ownership or editorial manifest changed; rollback refused/);
  await db.exec('ROLLBACK');
  console.log('PASS: rollback refuses a replacement bucket not created by 0004');
} finally {
  await db.close();
}
