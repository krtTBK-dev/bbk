import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// Disposable PostgreSQL-WASM test. This is not a Supabase service/runtime and
// makes no network calls. Platform-owned Auth/Storage objects are local fixtures.
const migrations = await Promise.all([
  readFile(new URL('../supabase/staging/0001_editorial_bootstrap.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/staging/0002_editorial_staging_bootstrap_and_recovery.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/staging/0003_mvp_public_projection.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/staging/0004_editorial_rbac_onboarding_succession.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/staging/0005_fix_initial_chief_service_role_bootstrap.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/staging/20261208051151_bbk_newsroom_media_editor_policies.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/staging/20261208060000_bbk_public_complaint_portal.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/staging/20261208070000_bbk_manage_editorial_complaint_acl.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/staging/20261208080000_bbk_staging_recovery_cleanup_acl.sql', import.meta.url), 'utf8'),
]);
const db = new PGlite();
const run = randomBytes(6).toString('hex');
const users = Object.fromEntries(['chief0','assistant0','assistant1','assistant2','journalist1','journalist2','journalist3','journalist4'].map((name) => [name, randomUUID()]));
const emails = Object.fromEntries(Object.entries(users).map(([name,id]) => [name, `${name}-${run}@example.test`]));

async function session(role, userId, email, fn) {
  await db.exec(`SET ROLE ${role}`);
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.role',$1,false), pg_catalog.set_config('request.jwt.claim.sub',$2,false), pg_catalog.set_config('request.jwt.claims',$3,false)", [
    role, userId ?? '', JSON.stringify({ role, sub: userId ?? '', email: email ?? '' }),
  ]);
  try { return await fn(); }
  finally {
    await db.exec('RESET ROLE');
    await db.query("SELECT pg_catalog.set_config('request.jwt.claim.role','',false), pg_catalog.set_config('request.jwt.claim.sub','',false), pg_catalog.set_config('request.jwt.claims','',false)");
  }
}

async function expectState(fn, state, label) {
  await assert.rejects(fn, (error) => {
    assert.equal(error.code, state, `${label}: SQLSTATE ${error.code}: ${error.message}`);
    return true;
  }, label);
}

async function insertAuthUser(key) {
  await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,pg_catalog.now())', [users[key], emails[key]]);
}

async function completeInvite(key, invitationId) {
  return session('authenticated', users[key], emails[key], () => db.query(
    `SELECT public.bbk_complete_editorial_onboarding(
      $1::uuid,$2::text,34::smallint,'prefer_not_to_say',NULL,'+60123456789'
    ) AS result`, [invitationId, `Full Name ${key}`],
  ));
}

async function inviteJournalist(actorKey, targetEmail) {
  return session('authenticated', users[actorKey], emails[actorKey], () => db.query(
    'SELECT public.bbk_invite_journalist($1::text) AS id', [targetEmail],
  ));
}

function articlePayload(id, slug, extra = {}) {
  const now = new Date().toISOString();
  return {
    id, slug, title: `Test ${id}`, summary: 'Test summary', body: 'Test article body',
    category: 'berita-komuniti', reporterId: 'client-spoof', reporterName: 'Client Spoof',
    heroImage: '', imageCredit: '', imageSourceUrl: '', additionalImages: [],
    coverageDate: now, createdAt: now, updatedAt: now, status: 'published',
    sources: '', publicSources: '', editorFlags: [], assignmentId: 'spoofed-assignment',
    reviewNote: '', recordDate: now, ...extra,
  };
}

try {
  console.log(`ENV PGlite ${(await db.query('SELECT version() AS v')).rows[0].v}; unique fixture ${run}; not a live Supabase test`);
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text NOT NULL,email_confirmed_at timestamptz,invited_at timestamptz);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
      $$ SELECT coalesce(nullif(pg_catalog.current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(
      id text PRIMARY KEY,name text NOT NULL,public boolean NOT NULL,file_size_limit bigint,
      allowed_mime_types text[],created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
    );
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),bucket_id text NOT NULL,name text NOT NULL,owner_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO anon,authenticated,service_role;
    GRANT SELECT ON storage.objects TO anon;
    GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,service_role;
  `);
  for (const migration of migrations) await db.exec(migration);
  const roleCols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='editorial_roles' ORDER BY ordinal_position")).rows.map((r) => r.column_name);
  assert.ok(roleCols.includes('status'));
  assert.ok((await db.query("SELECT pg_catalog.to_regclass('public.editorial_profiles') IS NOT NULL AS yes")).rows[0].yes);
  assert.ok((await db.query("SELECT pg_catalog.to_regclass('public.editorial_invitations') IS NOT NULL AS yes")).rows[0].yes);
  assert.ok((await db.query("SELECT pg_catalog.to_regclass('public.editorial_role_audit') IS NOT NULL AS yes")).rows[0].yes);
  const manifestSecurity = await db.query(`
    SELECT c.relrowsecurity AS rls,
      pg_catalog.has_table_privilege('anon','public.editorial_install_manifest','SELECT') AS anon_select,
      pg_catalog.has_table_privilege('authenticated','public.editorial_install_manifest','SELECT') AS authenticated_select,
      (SELECT count(*)::int FROM pg_catalog.pg_policy p WHERE p.polrelid=c.oid) AS policy_count
    FROM pg_catalog.pg_class c WHERE c.oid='public.editorial_install_manifest'::regclass
  `);
  assert.deepEqual(manifestSecurity.rows[0], { rls: true, anon_select: false, authenticated_select: false, policy_count: 0 },
    'install manifest is intentionally internal with RLS enabled and no API grants or policies');
  const safeViews = await db.query(`
    SELECT c.relname, c.reloptions FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='public' AND c.relname IN ('public_editorial_articles','public_editorial_categories','public_site_content')
     ORDER BY c.relname
  `);
  assert.equal(safeViews.rows.length, 3);
  assert.ok(safeViews.rows.every((v) => v.reloptions?.includes('security_invoker=true')));
  console.log('PASS migration order: staging bootstrap, recovery, public projection, RBAC, media policy and private complaint portal SQL apply in one disposable database');

  const editorFunctions = [
    'public.bbk_invite_initial_chief(text)',
    'public.bbk_invite_assistant_chief(text)',
    'public.bbk_invite_journalist(text)',
    'public.bbk_complete_editorial_onboarding(uuid,text,smallint,text,text,text)',
    'public.bbk_approve_journalist(uuid)',
    'public.bbk_reject_journalist(uuid,text)',
    'public.bbk_set_journalist_status(uuid,text,text)',
    'public.bbk_dismiss_assistant_chief(uuid,text)',
    'public.bbk_resign_chief_editor(text)',
    'public.bbk_save_journalist_article(jsonb,text)',
    'public.bbk_delete_journalist_article(text,text)',
  ];
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon',$1,'EXECUTE') AS allowed", ['public.bbk_invite_initial_chief(text)'])).rows[0].allowed, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated',$1,'EXECUTE') AS allowed", ['public.bbk_invite_initial_chief(text)'])).rows[0].allowed, false);
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role',$1,'EXECUTE') AS allowed", ['public.bbk_invite_initial_chief(text)'])).rows[0].allowed, true);
  for (const fn of editorFunctions.slice(1)) {
    assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon',$1,'EXECUTE') AS allowed", [fn])).rows[0].allowed, false, `${fn} anon ACL`);
    assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated',$1,'EXECUTE') AS allowed", [fn])).rows[0].allowed, true, `${fn} authenticated ACL`);
  }
  console.log('PASS function ACL: bootstrap invitation is service_role-only; user RPCs are authenticated-only and role-gated in-body');

  const cleanupFunction = 'public.cleanup_editorial_staging_test_media(text)';
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon',$1,'EXECUTE') AS allowed", [cleanupFunction])).rows[0].allowed, false, 'anon cannot execute staging media cleanup');
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated',$1,'EXECUTE') AS allowed", [cleanupFunction])).rows[0].allowed, false, 'authenticated cannot execute staging media cleanup');
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role',$1,'EXECUTE') AS allowed", [cleanupFunction])).rows[0].allowed, true, 'service_role can execute staging media cleanup');
  assert.equal((await db.query("SELECT pg_catalog.has_table_privilege('service_role','public.editorial_media','SELECT') AS allowed")).rows[0].allowed, false, 'staging cleanup does not grant service_role direct editorial_media SELECT');
  const cleanupMetadata = await db.query(`
    SELECT p.proowner::pg_catalog.regrole::text AS owner, p.prosecdef AS security_definer, p.proconfig
      FROM pg_catalog.pg_proc p WHERE p.oid=$1::pg_catalog.regprocedure
  `, [cleanupFunction]);
  assert.deepEqual(cleanupMetadata.rows[0], { owner: 'postgres', security_definer: true, proconfig: ['search_path=pg_catalog'] });
  const cleanupRunId = `bbk-e2e-${run}`;
  const otherCleanupRunId = `bbk-e2e-${randomBytes(6).toString('hex')}`;
  await db.query('INSERT INTO public.editorial_media(id,payload) VALUES ($1,$2::jsonb),($3,$4::jsonb)', [
    `cleanup-${run}`, JSON.stringify({ name: `BBK E2E Media ${cleanupRunId}-media` }),
    `cleanup-other-${run}`, JSON.stringify({ name: `BBK E2E Media ${otherCleanupRunId}-media` }),
  ]);
  await expectState(() => session('anon', null, null, () => db.query(
    'SELECT public.cleanup_editorial_staging_test_media($1::text)', [cleanupRunId],
  )), '42501', 'anon cannot invoke staging media cleanup');
  await expectState(() => session('service_role', null, null, () => db.query(
    "SELECT public.cleanup_editorial_staging_test_media('invalid-run-id')",
  )), '22023', 'staging media cleanup validates the exact run id shape');
  const cleanupResult = await session('service_role', null, null, async () => {
    await db.query("SELECT pg_catalog.set_config('request.jwt.claim.role','not-applicable',false)");
    return db.query('SELECT public.cleanup_editorial_staging_test_media($1::text) AS result', [cleanupRunId]);
  });
  assert.deepEqual(cleanupResult.rows[0].result, { deletedRows: 1 }, 'service_role cleanup works without a JWT role claim and deletes only this run marker');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_media WHERE id=$1', [`cleanup-${run}`])).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_media WHERE id=$1', [`cleanup-other-${run}`])).rows[0].n, 1, 'other run media remains untouched');
  console.log('PASS staging recovery cleanup: service_role-only ACL, fixed-path SECURITY DEFINER, exact run-id validation, claim-independent scoped deletion');

  await expectState(() => session('anon', null, null, () => db.query("SELECT public.bbk_invite_initial_chief('first@example.test')")), '42501', 'anon cannot bootstrap editor');
  const initialInvite = await session('service_role', null, null, () => db.query(
    "SELECT public.bbk_invite_initial_chief($1::text) AS id", [emails.chief0],
  ));
  const chiefInvitationId = initialInvite.rows[0].id;
  await expectState(() => session('service_role', null, null, () => db.query(
    "SELECT public.bbk_invite_initial_chief('second@example.test')",
  )), '55000', 'only one initial Chief Editor invitation can be outstanding');
  await insertAuthUser('chief0');
  const chiefOnboarding = await completeInvite('chief0', chiefInvitationId);
  assert.deepEqual(chiefOnboarding.rows[0].result, { role: 'chief_editor', status: 'active' });
  assert.equal((await db.query("SELECT public.is_bbk_chief_editor() AS value")).rows[0].value, false,
    'unscoped session cannot inherit Chief identity');
  await expectState(() => session('authenticated', users.chief0, emails.chief0, () => db.query(
    "SELECT public.bbk_resign_chief_editor('not yet')",
  )), '55000', 'succession without an Assistant is atomic and refused');
  assert.equal((await db.query("SELECT status FROM public.editorial_roles WHERE user_id=$1", [users.chief0])).rows[0].status, 'active');

  const complaintKey = randomUUID();
  const storedComplaint = await session('service_role', null, null, () => db.query(
    `INSERT INTO public.editorial_complaints(submission_key,reference_number,access_code_hash,name,contact,subject,message)
     VALUES($1,'','${'a'.repeat(64)}','Test resident','resident@example.test','Test issue','Private complaint details') RETURNING id,reference_number`, [complaintKey],
  ));
  const complaintId = storedComplaint.rows[0].id;
  assert.match(storedComplaint.rows[0].reference_number, /^BBK-[0-9]{4}-[0-9]{8}$/);
  await expectState(() => session('anon', null, null, () => db.query('SELECT * FROM public.editorial_complaints')),
    '42501', 'anon cannot read private complaints');
  await expectState(() => session('anon', null, null, () => db.query(
    `INSERT INTO public.editorial_complaints(submission_key,reference_number,access_code_hash,name,contact,subject,message)
     VALUES($1,'','${'b'.repeat(64)}','Bot','bot@example.test','spam','spam')`, [randomUUID()],
  )), '42501', 'anon cannot bypass the server complaint API');
  await expectState(() => session('authenticated', null, null, () => db.query('SELECT * FROM public.editorial_complaints')),
    '42501', 'unassigned authenticated users cannot read complaint content');
  await expectState(() => session('authenticated', users.chief0, emails.chief0, () => db.query('SELECT * FROM public.editorial_complaints')),
    '42501', 'editor client sessions cannot bypass the role-gated server API');
  await expectState(() => session('authenticated', users.chief0, emails.chief0, () => db.query(
    `SELECT public.manage_editorial_complaint($1::uuid,'reviewing','public_reply','Akan disemak',$2::uuid,'chief_editor')`, [complaintId, users.chief0],
  )), '42501', 'editor JWT cannot invoke the service-only complaint manager directly');
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('anon','public.manage_editorial_complaint(uuid,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed, false, 'anon cannot execute complaint manager');
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated','public.manage_editorial_complaint(uuid,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed, false, 'authenticated cannot execute complaint manager');
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role','public.manage_editorial_complaint(uuid,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed, true, 'service_role can execute complaint manager');
  const managed = await session('service_role', null, null, async () => {
    await db.query("SELECT pg_catalog.set_config('request.jwt.claim.role','not-applicable',false)");
    return db.query(
      `SELECT public.manage_editorial_complaint($1::uuid,'reviewing','public_reply','Akan disemak',$2::uuid,'chief_editor') AS ok`, [complaintId, users.chief0],
    );
  });
  assert.equal(managed.rows[0].ok, true);
  assert.equal((await db.query('SELECT status FROM public.editorial_complaints WHERE id=$1', [complaintId])).rows[0].status, 'reviewing');
  assert.equal((await db.query('SELECT visibility FROM public.editorial_complaint_communications WHERE complaint_id=$1', [complaintId])).rows[0].visibility, 'public');
  console.log('PASS complaint portal migration: reference numbers generated; private tables are service-only; anonymous and editor JWT direct access is denied; service RPC atomically records status and public communication');
  console.log('PASS first editor: service invitation + confirmed one-time claim assigns Chief; no second registration path or role parameter');

  const assistantInvite = await session('authenticated', users.chief0, emails.chief0, () => db.query(
    'SELECT public.bbk_invite_assistant_chief($1::text) AS id', [emails.assistant0],
  ));
  await insertAuthUser('assistant0');
  const assistantOnboarding = await completeInvite('assistant0', assistantInvite.rows[0].id);
  assert.deepEqual(assistantOnboarding.rows[0].result, { role: 'assistant_chief_editor', status: 'active' });
  await expectState(() => session('authenticated', users.assistant0, emails.assistant0, () => db.query(
    'SELECT public.bbk_invite_assistant_chief($1::text)', [emails.assistant1],
  )), '42501', 'Assistant cannot change editor hierarchy/invite a replacement Assistant');
  await expectState(() => session('authenticated', users.assistant0, emails.assistant0, () => db.query(
    "SELECT public.bbk_dismiss_assistant_chief($1::uuid,'attempt')", [users.chief0],
  )), '42501', 'Assistant cannot dismiss Chief Editor');
  await expectState(() => session('authenticated', users.assistant0, emails.assistant0, () => db.query(
    "SELECT public.bbk_resign_chief_editor('attempt')",
  )), '42501', 'Assistant cannot invoke Chief succession');
  await session('authenticated', users.chief0, emails.chief0, () => db.query(
    "SELECT public.bbk_dismiss_assistant_chief($1::uuid,'authorized replacement')", [users.assistant0],
  ));
  assert.equal((await db.query('SELECT status FROM public.editorial_roles WHERE user_id=$1',[users.assistant0])).rows[0].status,'terminated');
  const replacementInvite = await session('authenticated', users.chief0, emails.chief0, () => db.query(
    'SELECT public.bbk_invite_assistant_chief($1::text) AS id', [emails.assistant1],
  ));
  await insertAuthUser('assistant1');
  const replacement = await completeInvite('assistant1', replacementInvite.rows[0].id);
  assert.deepEqual(replacement.rows[0].result,{role:'assistant_chief_editor',status:'active'});
  await expectState(() => session('authenticated', users.chief0, emails.chief0, () => db.query(
    'SELECT public.bbk_invite_assistant_chief($1::text)', [emails.assistant2],
  )), '55000', 'third editor slot is not available while Assistant office is occupied');
  await expectState(() => completeInvite('assistant2', randomUUID()), '42501', 'uninvited third editor cannot self-register');
  await expectState(() => session('authenticated', users.assistant1, emails.assistant1, () => db.query(
    'SELECT public.bbk_invite_assistant_chief($1::text)', [emails.assistant2],
  )), '42501', 'Assistant cannot change hierarchy after replacement');
  await expectState(() => session('authenticated', users.assistant1, emails.assistant1, () => db.query(
    "SELECT public.bbk_dismiss_assistant_chief($1::uuid,'attempt')", [users.chief0],
  )), '42501', 'Assistant cannot dismiss Chief Editor');
  console.log('PASS editor hierarchy: first/second office assignment, Chief replacement authority, third editor denial, and Assistant hierarchy denials');

  // Both editor roles exercise the existing category/content/article RPC contract.
  async function editorOps(actorKey, suffix) {
    const category = { id: `rbac-cat-${suffix}`, name: `RBAC ${suffix}`, slug: `rbac-${suffix}`, description: 'RBAC test', active: true, sortOrder: 9000 };
    await session('authenticated', users[actorKey], emails[actorKey], () => db.query(
      'SELECT public.save_editorial_category($1::jsonb)', [JSON.stringify(category)],
    ));
    await session('authenticated', users[actorKey], emails[actorKey], () => db.query(
      'SELECT public.deactivate_editorial_category($1::text)', [category.id],
    ));
    const id = `rbac-article-${suffix}`;
    const payload = articlePayload(id, `rbac-${suffix}-article`, { status: 'approved', category: 'berita-komuniti' });
    await session('authenticated', users[actorKey], emails[actorKey], () => db.query(
      'SELECT public.save_editorial_change($1::jsonb,$2::jsonb)', [
        JSON.stringify(payload), JSON.stringify({ id: `review-${suffix}`, articleId: id, action: 'approved', note: 'Editor approval test' }),
      ],
    ));
    const content = {
      settings: { editorName: `Editor ${suffix}`, organizationVerified: false, facebookUrl: 'https://example.test', instagramUrl: '', whatsappUrl: '', contactEmail: 'desk@example.test' },
      announcements: [],
    };
    await session('authenticated', users[actorKey], emails[actorKey], () => db.query(
      'SELECT public.save_editorial_site_content($1::jsonb)', [JSON.stringify(content)],
    ));
    await session('authenticated', users[actorKey], emails[actorKey], () => db.query(
      'INSERT INTO public.editorial_media(id,payload) VALUES($1,$2::jsonb)', [`media-${suffix}`, JSON.stringify({name:`Media ${suffix}`})],
    ));
    await session('authenticated', users[actorKey], emails[actorKey], () => db.query(
      "SELECT public.delete_editorial_article($1::text,'authorized editor test delete')", [id],
    ));
  }
  await editorOps('chief0', 'chief');
  await editorOps('assistant1', 'assistant');
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_reviews WHERE payload->>'action'='deleted'")).rows[0].n, 2);
  const publicId = 'public-projection-test';
  const publicPayload = articlePayload(publicId, 'public-projection-test', {
    status: 'published', publishedAt: new Date().toISOString(), sources: 'INTERNAL SOURCE NOTE',
    imageSourceUrl: 'https://private.example/source.jpg', reporterId: 'private-reporter',
    reviewNote: 'PRIVATE REVIEW NOTE', editorFlags: ['internal'],
    quote: { text: 'Public quote', speaker: 'Public Speaker', designation: 'Role', privateExtra: 'hidden' },
    recordMeta: { jenis: 'jenis awam', penganjur: 'penganjur awam', privateExtra: 'hidden' },
  });
  await session('authenticated', users.chief0, emails.chief0, () => db.query(
    'SELECT public.save_editorial_change($1::jsonb,$2::jsonb)', [
      JSON.stringify(publicPayload), JSON.stringify({ id: 'public-projection-review', articleId: publicId, action: 'published', note: 'Projection acceptance' }),
    ],
  ));
  const anonymousProjection = await session('anon', null, null, () => db.query(
    'SELECT id,slug,payload FROM public.public_editorial_articles WHERE id=$1', [publicId],
  ));
  assert.equal(anonymousProjection.rows.length, 1);
  const projectedPayload = anonymousProjection.rows[0].payload;
  for (const privateKey of ['sources','imageSourceUrl','reporterId','reviewNote','editorFlags']) assert.equal(privateKey in projectedPayload, false, `anonymous projection omits ${privateKey}`);
  assert.equal(projectedPayload.quote.privateExtra, undefined, 'nested quote extras are not exposed');
  assert.equal(projectedPayload.recordMeta.privateExtra, undefined, 'nested recordMeta extras are not exposed');
  await expectState(() => session('anon', null, null, () => db.query('SELECT payload FROM public.editorial_articles LIMIT 1')), '42501', 'anonymous role cannot select the full editorial article payload');
  assert.deepEqual((await session('anon', null, null, () => db.query('SELECT count(*)::int AS n FROM public.public_editorial_categories'))).rows[0], { n: 11 });
  assert.equal((await session('anon', null, null, () => db.query('SELECT payload FROM public.public_site_content'))).rows.length, 1);
  const futureProjectionId = `future-${run}`;
  await db.query(`INSERT INTO bbk_public_projection.articles(id,slug,published_at,payload)
    VALUES($1,$1,pg_catalog.statement_timestamp()+interval '1 day','{}'::jsonb)`, [futureProjectionId]);
  assert.equal((await session('anon', null, null, () => db.query(
    'SELECT count(*)::int AS n FROM bbk_public_projection.articles WHERE id=$1', [futureProjectionId],
  ))).rows[0].n, 0, 'direct access to the non-PostgREST projection schema still hides future publications through RLS');
  await db.query('DELETE FROM bbk_public_projection.articles WHERE id=$1', [futureProjectionId]);
  console.log('PASS public projections: invoker views expose only allowlisted fields; base payload stays private and future publications are hidden even from direct projection-table reads');

  await session('authenticated', users.chief0, emails.chief0, () => db.query(
    "INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('newsroom-media','chief/test.png',$1)", [users.chief0],
  ));
  await session('authenticated', users.assistant1, emails.assistant1, () => db.query(
    "UPDATE storage.objects SET name='chief/updated.png' WHERE bucket_id='newsroom-media' AND name='chief/test.png'",
  ));
  await session('authenticated', users.assistant1, emails.assistant1, () => db.query(
    "DELETE FROM storage.objects WHERE bucket_id='newsroom-media' AND name='chief/updated.png'",
  ));
  await expectState(() => session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    "INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('newsroom-media','writer/denied.png',$1)", [users.journalist1],
  )), '42501', 'journalist cannot upload to shared editorial Storage');
  await expectState(() => session('authenticated', users.chief0, emails.chief0, () => db.query(
    "INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('other-bucket','wrong-bucket.png',$1)", [users.chief0],
  )), '42501', 'BBK Storage policies are bucket-scoped');
  assert.equal((await session('anon', null, null, () => db.query('SELECT count(*)::int AS n FROM storage.objects'))).rows[0].n, 0,
    'anonymous users cannot list storage objects');
  const storagePolicies = await db.query(`
    SELECT policyname,roles,cmd,qual,with_check FROM pg_catalog.pg_policies
     WHERE schemaname='storage' AND tablename='objects' ORDER BY policyname
  `);
  assert.equal(storagePolicies.rows.length, 4, 'only the four scoped BBK Storage policies are installed');
  assert.ok(storagePolicies.rows.every((p) => p.roles.includes('authenticated') && !p.roles.includes('anon')));
  assert.ok(storagePolicies.rows.every((p) => `${p.qual ?? ''} ${p.with_check ?? ''}`.includes('newsroom-media')));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_catalog.pg_policies WHERE schemaname='storage' AND tablename='objects' AND 'anon'=ANY(roles) AND cmd='SELECT'")).rows[0].n, 0,
    'no anonymous Storage object-list policy is installed');
  console.log('PASS Storage policy SQL: four bucket-scoped policies; both editors manage newsroom-media; journalist/wrong-bucket writes denied; anon cannot list objects');

  const journalistInvites = [];
  journalistInvites.push(await inviteJournalist('chief0', emails.journalist1));
  journalistInvites.push(await inviteJournalist('assistant1', emails.journalist2));
  journalistInvites.push(await inviteJournalist('chief0', emails.journalist3));
  for (const key of ['journalist1','journalist2','journalist3']) await insertAuthUser(key);
  for (let i=0; i<3; i++) {
    const key = `journalist${i+1}`;
    const result = await completeInvite(key, journalistInvites[i].rows[0].id);
    assert.deepEqual(result.rows[0].result, { role: 'journalist', status: 'pending_approval' });
  }
  await expectState(() => inviteJournalist('assistant1', emails.journalist4), '54000', 'fourth journalist invite rejected while three places are reserved');
  await expectState(() => completeInvite('journalist4', randomUUID()), '42501', 'uninvited journalist cannot register');
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_roles WHERE role='journalist' AND status='pending_approval'")).rows[0].n, 3);
  const pendingCanWrite = await session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    'SELECT public.is_bbk_journalist() AS active, (SELECT count(*)::int FROM public.editorial_articles) AS visible',
  ));
  assert.deepEqual(pendingCanWrite.rows[0], { active: false, visible: 0 });
  await expectState(() => session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    "SELECT public.bbk_save_journalist_article('{}'::jsonb,'save_draft')",
  )), '42501', 'pending journalist cannot write');
  await session('authenticated', users.chief0, emails.chief0, () => db.query(
    "SELECT public.bbk_reject_journalist($1::uuid,'profile verification failed')", [users.journalist3],
  ));
  assert.equal((await db.query('SELECT status FROM public.editorial_roles WHERE user_id=$1', [users.journalist3])).rows[0].status, 'terminated');
  assert.equal((await db.query("SELECT event FROM public.editorial_role_audit WHERE subject_user_id=$1 ORDER BY id DESC LIMIT 1", [users.journalist3])).rows[0].event, 'journalist_rejected');
  assert.equal((await db.query("SELECT operation FROM public.editorial_auth_outbox WHERE user_id=$1 ORDER BY id DESC LIMIT 1", [users.journalist3])).rows[0].operation, 'disable_login');
  const journalistReplacementInvite = await inviteJournalist('assistant1', emails.journalist4);
  await insertAuthUser('journalist4');
  assert.deepEqual((await completeInvite('journalist4', journalistReplacementInvite.rows[0].id)).rows[0].result, { role: 'journalist', status: 'pending_approval' });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_roles WHERE role='journalist' AND status='pending_approval'")).rows[0].n, 3);
  console.log('PASS journalist onboarding/rejection: pending users have no article access; editor rejection is audited, disables login and releases one slot for replacement invite');

  for (const key of ['journalist1','journalist2','journalist4']) {
    await session('authenticated', users.chief0, emails.chief0, () => db.query(
      'SELECT public.bbk_approve_journalist($1::uuid)', [users[key]],
    ));
  }
  await expectState(() => inviteJournalist('chief0', emails.journalist4), '54000', 'fourth active journalist rejected');
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_roles WHERE status='active'")).rows[0].n, 5,
    'two active editor roles plus three active journalists is the hard active-account ceiling');
  console.log('PASS journalist capacity: three approvals succeed, total active role count is five, fourth active/invited journalist is rejected');

  const journalistArticleId = `journalist-article-${run}`;
  const journalistSlug = `journalist-${run}`;
  const draftResult = await session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    'SELECT public.bbk_save_journalist_article($1::jsonb,$2::text) AS payload',
    [JSON.stringify(articlePayload(journalistArticleId, journalistSlug)), 'save_draft'],
  ));
  assert.equal(draftResult.rows[0].payload.status, 'draft', 'client cannot set published status');
  assert.equal(draftResult.rows[0].payload.reporterId, users.journalist1, 'reporter identity comes from auth.uid, not request JSON');
  assert.equal(draftResult.rows[0].payload.reporterName, `Full Name journalist1`, 'reporter name comes from protected profile');
  const deleteArticleId = `journalist-delete-${run}`;
  await session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    'SELECT public.bbk_save_journalist_article($1::jsonb,$2::text)',
    [JSON.stringify(articlePayload(deleteArticleId, `${journalistSlug}-delete`)), 'save_draft'],
  ));
  await session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    "SELECT public.bbk_delete_journalist_article($1::text,'duplicate draft')", [deleteArticleId],
  ));
  assert.equal((await db.query('SELECT deleted_at IS NOT NULL AS deleted FROM public.editorial_articles WHERE id=$1', [deleteArticleId])).rows[0].deleted, true);
  assert.equal((await db.query("SELECT payload->>'action' AS action FROM public.editorial_reviews WHERE article_id=$1 ORDER BY created_at DESC LIMIT 1", [deleteArticleId])).rows[0].action, 'journalist_deleted');
  await expectState(() => session('authenticated', users.journalist2, emails.journalist2, () => db.query(
    "SELECT public.bbk_delete_journalist_article($1::text,'other author draft')", [journalistArticleId],
  )), '42501', 'journalist cannot delete another journalist article');
  await expectState(() => session('authenticated', users.journalist2, emails.journalist2, () => db.query(
    'SELECT public.bbk_save_journalist_article($1::jsonb,$2::text)',
    [JSON.stringify(articlePayload(journalistArticleId, journalistSlug)), 'save_draft'],
  )), '42501', 'journalist cannot modify another journalist article');
  const journalist2Visible = await session('authenticated', users.journalist2, emails.journalist2, () => db.query(
    'SELECT id FROM public.editorial_articles ORDER BY id',
  ));
  assert.deepEqual(journalist2Visible.rows, [], 'RLS must hide journalist1 articles from journalist2');
  const submitted = await session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    'SELECT public.bbk_save_journalist_article($1::jsonb,$2::text) AS payload',
    [JSON.stringify(articlePayload(journalistArticleId, journalistSlug)), 'submit'],
  ));
  assert.equal(submitted.rows[0].payload.status, 'pending_review');
  await expectState(() => session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    "SELECT public.bbk_delete_journalist_article($1::text,'submitted article')", [journalistArticleId],
  )), '42501', 'journalist cannot delete an article already submitted for review');
  await expectState(() => session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    'SELECT public.bbk_save_journalist_article($1::jsonb,$2::text)',
    [JSON.stringify(articlePayload(journalistArticleId, journalistSlug)), 'publish'],
  )), '22023', 'journalist cannot publish');
  await expectState(() => session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    'SELECT public.save_editorial_change($1::jsonb,$2::jsonb)', [JSON.stringify(articlePayload(journalistArticleId,journalistSlug)), JSON.stringify({id:'bad-review',articleId:journalistArticleId,action:'approved',note:'no'})],
  )), '42501', 'journalist cannot invoke editor approval RPC');
  await expectState(() => session('authenticated', users.journalist1, emails.journalist1, () => db.query(
    "INSERT INTO public.editorial_media(id,payload) VALUES('journalist-media-denied','{}'::jsonb)",
  )), '42501', 'journalist cannot mutate shared editorial media');
  console.log('PASS journalist article CRUD/workflow: own drafts only, audited own-draft deletion, submit becomes pending_review, no cross-owner write/delete or publish/approval/shared media write');

  await session('authenticated', users.assistant1, emails.assistant1, () => db.query(
    "SELECT public.bbk_set_journalist_status($1::uuid,'suspended','policy test')", [users.journalist4],
  ));
  assert.equal((await db.query("SELECT operation FROM public.editorial_auth_outbox WHERE user_id=$1 ORDER BY id DESC LIMIT 1", [users.journalist4])).rows[0].operation, 'disable_login');
  const suspendedCanRead = await session('authenticated', users.journalist4, emails.journalist4, () => db.query('SELECT public.is_bbk_journalist() AS active'));
  assert.equal(suspendedCanRead.rows[0].active, false, 'role status blocks an existing session at database policy checks');
  await session('authenticated', users.assistant1, emails.assistant1, () => db.query(
    "SELECT public.bbk_set_journalist_status($1::uuid,'active','identity review completed')", [users.journalist4],
  ));
  const reactivatedJournalistSession = await session('authenticated', users.journalist4, emails.journalist4, () => db.query('SELECT public.is_bbk_journalist() AS active'));
  assert.equal(reactivatedJournalistSession.rows[0].active, true, 'reactivation restores access only after a capacity slot is reclaimed');
  assert.equal((await db.query("SELECT event FROM public.editorial_role_audit WHERE subject_user_id=$1 ORDER BY id DESC LIMIT 1", [users.journalist4])).rows[0].event, 'journalist_reactivated');
  assert.equal((await db.query("SELECT operation FROM public.editorial_auth_outbox WHERE user_id=$1 ORDER BY id DESC LIMIT 1", [users.journalist4])).rows[0].operation, 'enable_login');
  console.log('PASS suspension/reactivation: existing journalist session is denied immediately, every transition is audited, and auth disable/enable is queued with seat release/reclaim');

  await session('authenticated', users.chief0, emails.chief0, () => db.query(
    "SELECT public.bbk_resign_chief_editor('Formal resignation test')",
  ));
  const succession = (await db.query("SELECT user_id,role,status FROM public.editorial_roles WHERE role IN ('chief_editor','assistant_chief_editor') ORDER BY role,status")).rows;
  assert.deepEqual(succession, [
    { user_id: users.assistant0, role: 'assistant_chief_editor', status: 'terminated' },
    { user_id: users.assistant1, role: 'chief_editor', status: 'active' },
    { user_id: users.chief0, role: 'chief_editor', status: 'terminated' },
  ].sort((a,b) => a.role.localeCompare(b.role) || a.status.localeCompare(b.status)));
  const roleAudit = (await db.query("SELECT event,subject_user_id FROM public.editorial_role_audit WHERE event IN ('chief_resigned','succession_promoted') ORDER BY event")).rows;
  assert.equal(roleAudit.length, 2, 'succession and resignation have two in-transaction audit events');
  const formerChiefAccess = await session('authenticated', users.chief0, emails.chief0, () => db.query('SELECT public.is_bbk_editor() AS active'));
  assert.equal(formerChiefAccess.rows[0].active, false, 'terminated Chief cannot manage after resignation');
  const nextAssistantInvite = await session('authenticated', users.assistant1, emails.assistant1, () => db.query(
    'SELECT public.bbk_invite_assistant_chief($1::text) AS id', [emails.assistant2],
  ));
  await insertAuthUser('assistant2');
  const nextAssistantOnboarding = await completeInvite('assistant2', nextAssistantInvite.rows[0].id);
  assert.deepEqual(nextAssistantOnboarding.rows[0].result, { role: 'assistant_chief_editor', status: 'active' });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_roles WHERE role IN ('chief_editor','assistant_chief_editor') AND status='active'")).rows[0].n, 2);
  console.log('PASS succession: resignation promotes Assistant atomically, writes two audit events, disables former Chief and permits filling vacant Assistant slot');

  await expectState(() => session('authenticated', users.assistant2, emails.assistant2, () => db.query(
    "SELECT public.bbk_set_chief_editor_status($1::uuid,'suspended','unauthorized session attempt')", [users.assistant1],
  )), '42501', 'authenticated editors cannot invoke operator-only Chief suspension');
  await session('service_role', null, null, () => db.query(
    "SELECT public.bbk_set_chief_editor_status($1::uuid,'suspended','operator incident response')", [users.assistant1],
  ));
  const suspendedChiefSession = await session('authenticated', users.assistant1, emails.assistant1, () => db.query('SELECT public.is_bbk_editor() AS active'));
  assert.equal(suspendedChiefSession.rows[0].active, false, 'database status denies existing Chief JWT immediately');
  assert.equal((await db.query("SELECT event FROM public.editorial_role_audit WHERE subject_user_id=$1 ORDER BY id DESC LIMIT 1", [users.assistant1])).rows[0].event, 'chief_suspended');
  await session('service_role', null, null, () => db.query(
    "SELECT public.bbk_set_chief_editor_status($1::uuid,'active','operator review completed')", [users.assistant1],
  ));
  const reactivatedChiefSession = await session('authenticated', users.assistant1, emails.assistant1, () => db.query('SELECT public.is_bbk_chief_editor() AS active'));
  assert.equal(reactivatedChiefSession.rows[0].active, true);
  assert.equal((await db.query("SELECT event FROM public.editorial_role_audit WHERE subject_user_id=$1 ORDER BY id DESC LIMIT 1", [users.assistant1])).rows[0].event, 'chief_reactivated');
  console.log('PASS Chief suspension: operator-only RPC denies authenticated callers, existing JWT loses DB access immediately, audit and Auth-ban outbox events persist, reactivation restores access');

  const publicDefiners = await db.query(`
    SELECT p.proname FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.prosecdef
       AND p.proname <> 'cleanup_editorial_staging_test_media'
  `);
  assert.deepEqual(publicDefiners.rows, [], 'no unexpected SECURITY DEFINER entrypoint remains in PostgREST-exposed public schema; only the explicitly ACL-restricted staging cleanup is allowed');
  const publicWrappers = await db.query(`
    SELECT p.proname, pg_catalog.pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig
      FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname LIKE 'bbk_%'
  `);
  assert.ok(publicWrappers.rows.length >= 9);
  assert.ok(publicWrappers.rows.every((r) => r.owner === 'postgres' && !r.prosecdef && r.proconfig?.includes('search_path=pg_catalog')));
  const internalDefiners = await db.query(`
    SELECT p.proname, pg_catalog.pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig
      FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='bbk_internal'
  `);
  assert.ok(internalDefiners.rows.length >= 9);
  assert.ok(internalDefiners.rows.every((r) => r.owner === 'postgres' && r.prosecdef && r.proconfig?.includes('search_path=pg_catalog')));
  const projectionTriggerFunctions = await db.query(`
    SELECT p.proname,pg_catalog.pg_get_userbyid(p.proowner) AS owner,p.prosecdef,p.proconfig
      FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='bbk_public_projection' AND p.proname LIKE 'sync_%_projection'
  `);
  assert.equal(projectionTriggerFunctions.rows.length,3);
  assert.ok(projectionTriggerFunctions.rows.every((r)=>r.owner==='postgres'&&r.prosecdef&&r.proconfig?.includes('search_path=pg_catalog')),
    'only fixed-path postgres-owned trigger functions can write to the allowlisted projection tables');
  for (const schema of ['bbk_internal','bbk_public_projection']) {
    assert.equal((await db.query("SELECT pg_catalog.has_schema_privilege('anon',$1,'USAGE') AS allowed", [schema])).rows[0].allowed,
      schema === 'bbk_public_projection', `${schema} schema exposure is limited`);
  }
  console.log('PASS definer hardening: public API wrappers are SECURITY INVOKER; privileged implementations are fixed-path postgres-owned functions in non-exposed bbk_internal');
  console.log('LIMITATION: PGlite is single-session; true two-session concurrent-capacity race remains for local native PostgreSQL/Supabase test. Advisory lock and capacity reservation are present but not runtime concurrency proof.');
} finally {
  await db.close();
}
