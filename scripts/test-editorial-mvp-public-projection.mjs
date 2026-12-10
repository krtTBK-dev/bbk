import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [migration0001, migration0002, projection] = await Promise.all([
  read('../supabase/staging/0001_editorial_bootstrap.sql'),
  read('../supabase/staging/0002_editorial_staging_bootstrap_and_recovery.sql'),
  read('../supabase/staging/0003_mvp_public_projection.sql'),
]);
const db = new PGlite();

try {
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text NOT NULL,email_confirmed_at timestamptz);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
      $$ SELECT coalesce(nullif(pg_catalog.current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text NOT NULL,public boolean NOT NULL,
      file_size_limit bigint,allowed_mime_types text[],created_at timestamptz NOT NULL DEFAULT pg_catalog.now());
    CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text NOT NULL,name text NOT NULL,owner_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT SELECT ON storage.objects TO anon;
    GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,service_role;
  `);
  await db.exec(migration0001);
  await db.exec(migration0002);
  await db.exec(projection);

  const views = (await db.query(`
    SELECT c.relname, c.reloptions
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='public' AND c.relname IN
       ('public_editorial_articles','public_editorial_categories','public_site_content')
     ORDER BY c.relname
  `)).rows;
  assert.equal(views.length, 3);
  for (const view of views) {
    assert.ok(view.reloptions.includes('security_invoker=true'), `${view.relname} must be SECURITY INVOKER`);
    assert.ok(view.reloptions.includes('security_barrier=true'), `${view.relname} must be a security barrier`);
  }

  const categories = (await db.query('SELECT count(*)::int AS n FROM public.public_editorial_categories')).rows[0].n;
  const site = (await db.query('SELECT payload FROM public.public_site_content')).rows[0].payload;
  assert.equal(categories, 11);
  assert.equal(site.settings.editorName, 'Ketua Editor');

  const publishedAt = '2026-12-01T00:00:00Z';
  const payload = {
    title: 'MVP Projection Test', summary: 'Public summary', body: 'Public body', category: 'berita-komuniti',
    reporterId: 'private-reporter', sources: 'PRIVATE NOTES', imageSourceUrl: 'https://private.test/source',
    recordMeta: { jenis: 'Program', pengerusi: 'PRIVATE FIELD' },
    publicSources: 'Public document', heroImage: '/images/public.jpg',
  };
  await db.query(`
    INSERT INTO public.editorial_articles(id,slug,status,published_at,payload,deleted_at,created_at,updated_at)
    VALUES ('mvp-published','mvp-published','published',$1,$2::jsonb,NULL,pg_catalog.now(),pg_catalog.now()),
           ('mvp-draft','mvp-draft','draft',NULL,$3::jsonb,NULL,pg_catalog.now(),pg_catalog.now())
  `, [publishedAt, JSON.stringify(payload), JSON.stringify({ ...payload, title: 'Draft must stay private' })]);

  await db.exec('SET ROLE anon');
  try {
    const publicRows = (await db.query('SELECT id,slug,payload FROM public.public_editorial_articles ORDER BY id')).rows;
    assert.equal(publicRows.length, 1);
    assert.equal(publicRows[0].id, 'mvp-published');
    assert.equal(publicRows[0].payload.title, 'MVP Projection Test');
    assert.equal(publicRows[0].payload.publicSources, 'Public document');
    for (const privateKey of ['reporterId','sources','imageSourceUrl']) {
      assert.equal(Object.hasOwn(publicRows[0].payload, privateKey), false, `${privateKey} must not be projected`);
    }
    assert.deepEqual(publicRows[0].payload.recordMeta, { jenis: 'Program' });
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.public_editorial_categories')).rows[0].n, 11);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.public_site_content')).rows[0].n, 1);
    await assert.rejects(db.query('SELECT payload FROM public.editorial_articles'), (error) => error.code === '42501');
  } finally {
    await db.exec('RESET ROLE');
  }

  await db.query(`UPDATE public.editorial_articles SET status='draft',published_at=NULL,payload=$1::jsonb WHERE id='mvp-published'`, [JSON.stringify(payload)]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.public_editorial_articles')).rows[0].n, 0,
    'unpublish must remove the public projection immediately');

  const funcs = (await db.query(`
    SELECT p.proname, pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') AS anon_exec,
           pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') AS auth_exec,
           pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE') AS service_exec
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname IN ('is_bbk_chief_editor','save_editorial_category',
       'deactivate_editorial_category','save_editorial_change','delete_editorial_article','save_editorial_site_content')
     ORDER BY p.proname
  `)).rows;
  assert.equal(funcs.length, 6);
  assert.ok(funcs.every((fn) => !fn.anon_exec && fn.auth_exec && !fn.service_exec), 'MVP RPC ACLs are authenticated-only');
  console.log('PASS: live-schema candidate migration projects sanitized public reads through SECURITY INVOKER views; all six MVP RPC ACLs remain authenticated-only.');
  console.log('PASS: anonymous can read published articles/categories/site content without source-table access; draft/unpublished content remains hidden.');
} finally {
  await db.close();
}
