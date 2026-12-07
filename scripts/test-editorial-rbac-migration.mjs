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
  readFile(new URL('../supabase/staging/storage_policies_editorial.sql', import.meta.url), 'utf8'),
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
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text NOT NULL,email_confirmed_at timestamptz,invited_at timestamptz,raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb);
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
  await db.exec(migrations[0]);
  await db.exec(migrations[1]);
  await db.exec(migrations[2]);
  await db.exec(migrations[3]);
  await db.exec(migrations[4]);
  // Supabase Storage policies are installed through its Dashboard Policies UI,
  // so the local behavioral suite applies the same reviewed policy SQL after RBAC.
  await db.exec(migrations[5]);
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
  console.log('PASS reconciled migration order: actual 0001 → 0002 → MVP projection → RBAC succession migration applies in one disposable database; role/status/author and protected manifest exist');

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
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('service_role','public.claim_editorial_auth_outbox(bigint)','EXECUTE') AS allowed")).rows[0].allowed, true,
    'only service_role can claim outbox work through the guarded RPC');
  assert.equal((await db.query("SELECT pg_catalog.has_function_privilege('authenticated','public.claim_editorial_auth_outbox(bigint)','EXECUTE') AS allowed")).rows[0].allowed, false);
  console.log('PASS function ACL: bootstrap invitation and outbox claim are service_role-only; user RPCs are authenticated-only and role-gated in-body');

  const outboxLeaseUser = randomUUID();
  await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,pg_catalog.now())', [outboxLeaseUser, `outbox-lease-${run}@example.test`]);
  const firstOutboxRow = await db.query(`
    INSERT INTO public.editorial_auth_outbox(user_id,operation)
    VALUES($1,'disable_login') RETURNING id
  `, [outboxLeaseUser]);
  const secondOutboxRow = await db.query(`
    INSERT INTO public.editorial_auth_outbox(user_id,operation)
    VALUES($1,'enable_login') RETURNING id
  `, [outboxLeaseUser]);
  const firstClaim = await session('service_role', null, null, () => db.query(
    'SELECT public.claim_editorial_auth_outbox($1::bigint) AS result', [firstOutboxRow.rows[0].id],
  ));
  assert.equal(firstClaim.rows[0].result.outcome, 'claimed');
  assert.equal(firstClaim.rows[0].result.row.attempts, 1);
  const blockedLaterClaim = await session('service_role', null, null, () => db.query(
    'SELECT public.claim_editorial_auth_outbox($1::bigint) AS result', [secondOutboxRow.rows[0].id],
  ));
  assert.equal(blockedLaterClaim.rows[0].result, null, 'same-user outbox operations cannot overtake a processing row');
  const completedAt = new Date().toISOString();
  await db.query("UPDATE public.editorial_auth_outbox SET state='completed',completed_at=$1,updated_at=$1 WHERE id=$2", [completedAt,firstOutboxRow.rows[0].id]);
  const nextClaim = await session('service_role', null, null, () => db.query(
    'SELECT public.claim_editorial_auth_outbox($1::bigint) AS result', [secondOutboxRow.rows[0].id],
  ));
  assert.equal(nextClaim.rows[0].result.outcome, 'claimed', 'next same-user operation becomes claimable after prior completion');
  await db.query("UPDATE public.editorial_auth_outbox SET state='completed',completed_at=$1,updated_at=$1 WHERE id=$2", [new Date().toISOString(),secondOutboxRow.rows[0].id]);

  const deliveryInvite = await db.query("INSERT INTO public.editorial_invitations(email,target_role,expires_at) VALUES($1,'journalist',pg_catalog.now()+interval '7 days') RETURNING id", [`outbox-retry-${run}@example.test`]);
  const delayedRow = await db.query("INSERT INTO public.editorial_auth_outbox(invitation_id,operation,next_attempt_at) VALUES($1,'send_invitation',pg_catalog.now()+interval '1 hour') RETURNING id", [deliveryInvite.rows[0].id]);
  const notDue = await session('service_role', null, null, () => db.query('SELECT public.claim_editorial_auth_outbox($1::bigint) AS result', [delayedRow.rows[0].id]));
  assert.equal(notDue.rows[0].result, null, 'backoff keeps a pending retry unclaimable until due');
  await db.query('UPDATE public.editorial_auth_outbox SET next_attempt_at=pg_catalog.now()-interval \'1 second\' WHERE id=$1', [delayedRow.rows[0].id]);
  const dueClaim = await session('service_role', null, null, () => db.query('SELECT public.claim_editorial_auth_outbox($1::bigint) AS result', [delayedRow.rows[0].id]));
  assert.equal(dueClaim.rows[0].result.row.attempts, 1);
  const duplicateClaim = await session('service_role', null, null, () => db.query('SELECT public.claim_editorial_auth_outbox($1::bigint) AS result', [delayedRow.rows[0].id]));
  assert.equal(duplicateClaim.rows[0].result, null, 'active lease prevents duplicate simultaneous processing');
  await db.query("UPDATE public.editorial_auth_outbox SET updated_at=pg_catalog.now()-interval '11 minutes',delivery_started_at=pg_catalog.now(),delivery_payload=$1::jsonb WHERE id=$2", [JSON.stringify({ actionLink: 'https://staging.example.test/auth/callback?token_hash=opaque' }), delayedRow.rows[0].id]);
  const reclaimed = await session('service_role', null, null, () => db.query('SELECT public.claim_editorial_auth_outbox($1::bigint) AS result', [delayedRow.rows[0].id]));
  assert.equal(reclaimed.rows[0].result.reclaimed, true);
  assert.equal(reclaimed.rows[0].result.row.attempts, 2);
  assert.deepEqual(reclaimed.rows[0].result.row.delivery_payload, { actionLink: 'https://staging.example.test/auth/callback?token_hash=opaque' }, 'reclaimed delivery retains the exact provider payload and idempotency basis');
  const ambiguousInvite = await db.query("INSERT INTO public.editorial_invitations(email,target_role,expires_at) VALUES($1,'journalist',pg_catalog.now()+interval '7 days') RETURNING id", [`outbox-ambiguous-${run}@example.test`]);
  const ambiguousRow = await db.query("INSERT INTO public.editorial_auth_outbox(invitation_id,operation,state,attempts,updated_at,delivery_started_at,delivery_payload) VALUES($1,'send_invitation','processing',1,pg_catalog.now()-interval '21 hours',pg_catalog.now()-interval '21 hours',$2::jsonb) RETURNING id", [ambiguousInvite.rows[0].id, JSON.stringify({ actionLink: 'https://staging.example.test/auth/callback?token_hash=ambiguous' })]);
  const ambiguousClaim = await session('service_role', null, null, () => db.query('SELECT public.claim_editorial_auth_outbox($1::bigint) AS result', [ambiguousRow.rows[0].id]));
  assert.equal(ambiguousClaim.rows[0].result.outcome, 'failed_ambiguous_delivery', 'old uncertain provider send is terminal rather than duplicated beyond provider idempotency window');
  const ambiguousState = await db.query('SELECT state,failure_code,delivery_payload FROM public.editorial_auth_outbox WHERE id=$1', [ambiguousRow.rows[0].id]);
  assert.deepEqual(ambiguousState.rows[0], { state: 'failed', failure_code: 'delivery_ambiguous', delivery_payload: null });
  console.log('PASS outbox claims: ordering, backoff readiness, leases, stable delivery payload, and old ambiguous sends fail closed instead of duplicate email');

  await expectState(() => session('anon', null, null, () => db.query("SELECT public.bbk_invite_initial_chief('first@example.test')")), '42501', 'anon cannot bootstrap editor');
  // The service-role function ACL is authoritative. The bootstrap must not
  // depend on PostgREST exposing the legacy individual role claim setting.
  await db.exec('SET ROLE service_role');
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.role','',false), pg_catalog.set_config('request.jwt.claims','{}',false)");
  const initialInviteWithoutLegacyClaim = await db.query(
    "SELECT public.bbk_invite_initial_chief($1::text) AS id", [emails.chief0],
  );
  await db.exec('RESET ROLE');
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.role','',false), pg_catalog.set_config('request.jwt.claims','',false)");
  const initialInvite = { rows: initialInviteWithoutLegacyClaim.rows };
  const chiefInvitationId = initialInvite.rows[0].id;
  await expectState(() => session('service_role', null, null, () => db.query(
    "SELECT public.bbk_invite_initial_chief('second@example.test')",
  )), '55000', 'only one initial Chief Editor invitation can be outstanding');
  await insertAuthUser('chief0');
  await db.query('UPDATE auth.users SET raw_user_meta_data=$1::jsonb WHERE id=$2', [JSON.stringify({ bbk_invitation_id: chiefInvitationId }), users.chief0]);
  const matchingAuthIdentity = await session('service_role', null, null, () => db.query('SELECT public.editorial_invitation_user_matches($1::text,$2::uuid) AS matches', [emails.chief0, chiefInvitationId]));
  assert.equal(matchingAuthIdentity.rows[0].matches, true, 'Auth link recovery recognizes only matching invitation metadata');
  const mismatchedAuthIdentity = await session('service_role', null, null, () => db.query('SELECT public.editorial_invitation_user_matches($1::text,$2::uuid) AS matches', [emails.chief0, randomUUID()]));
  assert.equal(mismatchedAuthIdentity.rows[0].matches, false, 'Auth link recovery rejects a different invitation id');
  const chiefOnboarding = await completeInvite('chief0', chiefInvitationId);
  assert.deepEqual(chiefOnboarding.rows[0].result, { role: 'chief_editor', status: 'active' });
  const secretOutboxPayload = JSON.stringify({ actionLink: 'https://staging.example.test/auth/callback?token_hash=must-not-leak' });
  await db.query('UPDATE public.editorial_auth_outbox SET delivery_payload=$1::jsonb WHERE invitation_id=$2', [secretOutboxPayload, chiefInvitationId]);
  const visibleDelivery = await session('authenticated', users.chief0, emails.chief0, () => db.query('SELECT public.bbk_list_editorial_invitation_delivery() AS rows'));
  const chiefDelivery = visibleDelivery.rows[0].rows.find((item) => item.invitation_id === chiefInvitationId);
  assert.equal(chiefDelivery.delivery_state, 'pending');
  assert.equal(chiefDelivery.attempts, 0);
  assert.equal(JSON.stringify(chiefDelivery).includes('must-not-leak'), false, 'editor-facing delivery status never exposes Auth bearer tokens');
  await db.query('UPDATE public.editorial_auth_outbox SET delivery_payload=NULL WHERE invitation_id=$1', [chiefInvitationId]);
  const safeRetryInvite = await db.query("INSERT INTO public.editorial_invitations(email,target_role,expires_at) VALUES($1,'journalist',pg_catalog.now()+interval '7 days') RETURNING id", [`outbox-safe-retry-${run}@example.test`]);
  await db.query("INSERT INTO public.editorial_auth_outbox(invitation_id,operation,state,attempts,failure_code) VALUES($1,'send_invitation','failed',1,'provider_rejected_400')", [safeRetryInvite.rows[0].id]);
  const queuedRetry = await session('authenticated', users.chief0, emails.chief0, () => db.query('SELECT public.bbk_retry_editorial_invitation_delivery($1::uuid) AS id', [safeRetryInvite.rows[0].id]));
  assert.ok(queuedRetry.rows[0].id);
  assert.equal((await db.query('SELECT state FROM public.editorial_auth_outbox WHERE id=$1', [queuedRetry.rows[0].id])).rows[0].state, 'pending');
  await expectState(() => session('authenticated', users.chief0, emails.chief0, () => db.query('SELECT public.bbk_retry_editorial_invitation_delivery($1::uuid)', [safeRetryInvite.rows[0].id])), '55000', 'a pending retry cannot be enqueued twice');
  const ambiguousRetryInvite = await db.query("INSERT INTO public.editorial_invitations(email,target_role,expires_at) VALUES($1,'journalist',pg_catalog.now()+interval '7 days') RETURNING id", [`outbox-no-retry-${run}@example.test`]);
  await db.query("INSERT INTO public.editorial_auth_outbox(invitation_id,operation,state,attempts,failure_code,delivery_started_at) VALUES($1,'send_invitation','failed',5,'delivery_ambiguous',pg_catalog.now())", [ambiguousRetryInvite.rows[0].id]);
  await expectState(() => session('authenticated', users.chief0, emails.chief0, () => db.query('SELECT public.bbk_retry_editorial_invitation_delivery($1::uuid)', [ambiguousRetryInvite.rows[0].id])), '55000', 'an uncertain provider acknowledgement cannot be manually resent');
  await db.query("UPDATE public.editorial_invitations SET status='cancelled' WHERE id IN ($1,$2)", [safeRetryInvite.rows[0].id, ambiguousRetryInvite.rows[0].id]);
  assert.equal((await db.query("SELECT public.is_bbk_chief_editor() AS value")).rows[0].value, false,
    'unscoped session cannot inherit Chief identity');
  await expectState(() => session('authenticated', users.chief0, emails.chief0, () => db.query(
    "SELECT public.bbk_resign_chief_editor('not yet')",
  )), '55000', 'succession without an Assistant is atomic and refused');
  assert.equal((await db.query("SELECT status FROM public.editorial_roles WHERE user_id=$1", [users.chief0])).rows[0].status, 'active');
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
  `);
  assert.deepEqual(publicDefiners.rows, [], 'no SECURITY DEFINER entrypoint remains in PostgREST-exposed public schema');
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
  for (const signature of [
    'public.cleanup_editorial_staging_test_media(text)',
    'bbk_internal.cleanup_editorial_staging_test_media(text)',
  ]) {
    const acl = await db.query(`SELECT
      pg_catalog.has_function_privilege('anon',$1,'EXECUTE') AS anon_execute,
      pg_catalog.has_function_privilege('authenticated',$1,'EXECUTE') AS authenticated_execute,
      pg_catalog.has_function_privilege('service_role',$1,'EXECUTE') AS service_role_execute`, [signature]);
    assert.deepEqual(acl.rows[0], { anon_execute: false, authenticated_execute: false, service_role_execute: true },
      `${signature} must remain service_role-only after SECURITY DEFINER relocation`);
  }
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
  console.log('PASS definer hardening: public wrappers are SECURITY INVOKER; internal definers are fixed-path postgres-owned; cleanup RPC EXECUTE remains service_role-only on public wrapper and private implementation');

  const cleanupRunId = 'bbk-phase2-a1b2c3d4e5f6';
  const cleanupAssistantId = randomUUID();
  const cleanupAssistantEmail = `assistant+${cleanupRunId}@example.test`;
  await db.query('UPDATE public.editorial_roles SET status=\'terminated\' WHERE user_id=$1 AND role=\'assistant_chief_editor\'', [users.assistant2]);
  const cleanupStartedAt = new Date(Date.now()-1_000).toISOString();
  const cleanupInvite = await db.query(
    "INSERT INTO public.editorial_invitations(email,target_role,created_by,expires_at) VALUES($1,'assistant_chief_editor',$2,pg_catalog.now()+interval '7 days') RETURNING id",
    [cleanupAssistantEmail, users.assistant1],
  );
  const cleanupInvitationId = cleanupInvite.rows[0].id;
  await db.query(`INSERT INTO auth.users(id,email,email_confirmed_at,invited_at,raw_user_meta_data)
    VALUES($1,$2,pg_catalog.now(),pg_catalog.now(),pg_catalog.jsonb_build_object('bbk_invitation_id',$3::text))`,
    [cleanupAssistantId, cleanupAssistantEmail, cleanupInvitationId]);
  await db.query("UPDATE public.editorial_invitations SET status='accepted',accepted_user_id=$2,accepted_at=pg_catalog.now() WHERE id=$1", [cleanupInvitationId, cleanupAssistantId]);
  await db.query("INSERT INTO public.editorial_auth_outbox(invitation_id,operation) VALUES($1,'send_invitation')", [cleanupInvitationId]);
  await db.query("INSERT INTO public.editorial_roles(user_id,role,status) VALUES($1,'assistant_chief_editor','active')", [cleanupAssistantId]);
  await db.query(`INSERT INTO public.editorial_articles(id,slug,status,payload,author_user_id,created_at,updated_at)
    VALUES
      ($1::text,$2::text,'draft',pg_catalog.jsonb_build_object('id',$1::text,'slug',$2::text,'title','Run-owned draft'),$3::uuid,pg_catalog.now(),pg_catalog.now()),
      ($4::text,$5::text,'draft',pg_catalog.jsonb_build_object('id',$4::text,'slug',$5::text,'title','Chief run control'),$6::uuid,pg_catalog.now(),pg_catalog.now()),
      ('unrelated-cleanup-control','unrelated-cleanup-control','draft',pg_catalog.jsonb_build_object('id','unrelated-cleanup-control','slug','unrelated-cleanup-control','title','Must remain'),$6,pg_catalog.now(),pg_catalog.now())`,
    ['bbk-phase2-a1b2c3d4e5f6-journalist-draft','bbk-phase2-a1b2c3d4e5f6-journalist-draft',cleanupAssistantId,
      'bbk-phase2-a1b2c3d4e5f6-editor-control','bbk-phase2-a1b2c3d4e5f6-editor-control',users.assistant1]);
  await db.query(`INSERT INTO public.editorial_reviews(id,article_id,editor_user_id,payload,created_at)
    VALUES('phase2-cleanup-review','bbk-phase2-a1b2c3d4e5f6-journalist-draft',$1,
      pg_catalog.jsonb_build_object('id','phase2-cleanup-review','articleId','bbk-phase2-a1b2c3d4e5f6-journalist-draft'),pg_catalog.now())`, [cleanupAssistantId]);
  const testSuccession = await session('authenticated', users.assistant1, emails.assistant1, () => db.query(
    'SELECT public.bbk_resign_chief_editor($1::text) AS result', [`Phase2 acceptance run ${cleanupRunId}`],
  ));
  assert.equal(testSuccession.rows[0].result.chiefEditorId, cleanupAssistantId);
  const cleanupResult = await session('service_role', null, null, () => db.query(
    'SELECT public.cleanup_editorial_staging_acceptance_run($1::text,$2::uuid,$3::timestamptz) AS result',
    [cleanupRunId, users.assistant1, cleanupStartedAt],
  ));
  assert.equal(cleanupResult.rows[0].result.chiefRestored, true);
  assert.deepEqual(cleanupResult.rows[0].result.testUserIds, [cleanupAssistantId]);
  assert.equal(cleanupResult.rows[0].result.deletedArticles, 2);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_reviews WHERE id='phase2-cleanup-review' ")).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_articles WHERE id='unrelated-cleanup-control' ")).rows[0].n, 1);
  assert.equal((await db.query('SELECT status FROM public.editorial_roles WHERE user_id=$1 AND role=\'chief_editor\'', [users.assistant1])).rows[0].status, 'active');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_roles WHERE user_id=$1', [cleanupAssistantId])).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_auth_outbox WHERE user_id=$1', [cleanupAssistantId])).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM auth.users WHERE id=$1', [cleanupAssistantId])).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_role_audit WHERE event='acceptance_fixture_restored' AND subject_user_id=$1 AND note=$2", [users.assistant1, `Phase2 acceptance run ${cleanupRunId}`])).rows[0].n, 1);
  const cleanupAgain = await session('service_role', null, null, () => db.query(
    'SELECT public.cleanup_editorial_staging_acceptance_run($1::text,$2::uuid,$3::timestamptz) AS result',
    [cleanupRunId, users.assistant1, cleanupStartedAt],
  ));
  assert.equal(cleanupAgain.rows[0].result.chiefRestored, false);
  assert.equal(cleanupAgain.rows[0].result.deletedAuthUsers, 0);
  await db.query('UPDATE public.editorial_roles SET status=\'active\' WHERE user_id=$1 AND role=\'assistant_chief_editor\'', [users.assistant2]);

  const unsafeRunId = 'bbk-phase2-b2c3d4e5f6a1';
  const unsafeInvite = await db.query(
    "INSERT INTO public.editorial_invitations(email,target_role,created_by,expires_at) VALUES($1,'assistant_chief_editor',$2,pg_catalog.now()+interval '7 days') RETURNING id",
    [`unauthorized+${unsafeRunId}@example.test`, users.assistant0],
  );
  await expectState(() => session('service_role', null, null, () => db.query(
    'SELECT public.cleanup_editorial_staging_acceptance_run($1::text,$2::uuid,$3::timestamptz)',
    [unsafeRunId, users.assistant1, cleanupStartedAt],
  )), '55000', 'cleanup refuses a tagged invitation created by an unproven actor');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.editorial_invitations WHERE id=$1', [unsafeInvite.rows[0].id])).rows[0].n, 1);
  await db.query('DELETE FROM public.editorial_invitations WHERE id=$1', [unsafeInvite.rows[0].id]);
  console.log('PASS staging acceptance cleanup: invitation-provenance-only Auth deletion, tagged data removal, verified succession restoration, idempotent repeat, and refusal to remove an externally-owned fixture');
  console.log('LIMITATION: PGlite is single-session; true two-session concurrent-capacity race remains for local native PostgreSQL/Supabase test. Advisory lock and capacity reservation are present but not runtime concurrency proof.');
} finally {
  await db.close();
}
