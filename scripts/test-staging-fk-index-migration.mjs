import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(
  new URL('../supabase/staging/20261211034500_bbk_fk_supporting_indexes.sql', import.meta.url),
  'utf8',
);

const expected = [
  ['editorial_auth_outbox_invitation_id_idx', 'editorial_auth_outbox', 'invitation_id'],
  ['editorial_auth_outbox_user_id_idx', 'editorial_auth_outbox', 'user_id'],
  ['editorial_homepage_layout_updated_by_idx', 'editorial_homepage_layout', 'updated_by'],
  ['editorial_invitations_accepted_user_id_idx', 'editorial_invitations', 'accepted_user_id'],
  ['editorial_invitations_created_by_idx', 'editorial_invitations', 'created_by'],
  ['editorial_reviews_editor_user_id_idx', 'editorial_reviews', 'editor_user_id'],
  ['editorial_role_audit_actor_user_id_idx', 'editorial_role_audit', 'actor_user_id'],
  ['editorial_role_audit_invitation_id_idx', 'editorial_role_audit', 'invitation_id'],
  ['editorial_role_audit_subject_user_id_idx', 'editorial_role_audit', 'subject_user_id'],
  ['editorial_site_content_updated_by_idx', 'editorial_site_content', 'updated_by'],
];

const db = new PGlite();
try {
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);

    CREATE TABLE public.editorial_invitations (
      id uuid PRIMARY KEY,
      accepted_user_id uuid REFERENCES auth.users(id),
      created_by uuid REFERENCES auth.users(id)
    );

    CREATE TABLE public.editorial_articles (id text PRIMARY KEY);

    CREATE TABLE public.editorial_auth_outbox (
      id bigint PRIMARY KEY,
      invitation_id uuid REFERENCES public.editorial_invitations(id),
      user_id uuid REFERENCES auth.users(id)
    );

    CREATE TABLE public.editorial_homepage_layout (
      id text PRIMARY KEY,
      updated_by uuid REFERENCES auth.users(id)
    );

    CREATE TABLE public.editorial_reviews (
      id text PRIMARY KEY,
      article_id text REFERENCES public.editorial_articles(id),
      editor_user_id uuid REFERENCES auth.users(id)
    );

    CREATE TABLE public.editorial_role_audit (
      id bigint PRIMARY KEY,
      actor_user_id uuid REFERENCES auth.users(id),
      invitation_id uuid REFERENCES public.editorial_invitations(id),
      subject_user_id uuid REFERENCES auth.users(id)
    );

    CREATE TABLE public.editorial_site_content (
      id text PRIMARY KEY,
      updated_by uuid REFERENCES auth.users(id)
    );
  `);

  await db.exec(migration);
  const first = await db.query(`
    SELECT indexname, indexdef
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'public'
      AND indexname = ANY(ARRAY[${expected.map(([name]) => "'" + name + "'").join(",")}])
    ORDER BY indexname
  `);
  assert.equal(first.rows.length, 10, 'all ten supporting indexes must be created');

  for (const [name, table, column] of expected) {
    const row = first.rows.find((item) => item.indexname === name);
    assert.ok(row, `index exists: ${name}`);
    assert.ok(
      row.indexdef.includes(`ON public.${table} USING btree (${column})`),
      `index ${name} covers ${table}(${column}): ${row.indexdef}`,
    );
  }

  // Re-running is safe: CREATE INDEX IF NOT EXISTS must not create duplicates.
  await db.exec(migration);
  const second = await db.query(`
    SELECT count(*)::int AS count
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'public'
      AND indexname = ANY(ARRAY[${expected.map(([name]) => "'" + name + "'").join(",")}])
  `);
  assert.equal(second.rows[0].count, 10, 'rerunning the migration must remain idempotent');

  console.log('PASS: FK-index migration executes against a PostgreSQL fixture');
  console.log('PASS: all ten child-side FK indexes cover the expected columns');
  console.log('PASS: rerunning the migration is idempotent');
} finally {
  await db.close();
}
