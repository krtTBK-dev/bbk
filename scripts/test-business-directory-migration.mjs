import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(
  new URL('../supabase/staging/20261217010000_bbk_business_directory.sql', import.meta.url),
  'utf8',
);
const submissionRoute = await readFile(
  new URL('../app/api/public/business-submissions/route.ts', import.meta.url),
  'utf8',
);
const moderationRoute = await readFile(
  new URL('../app/api/editorial/businesses/route.ts', import.meta.url),
  'utf8',
);
const moderationUi = await readFile(
  new URL('../components/admin/business-directory-manager.tsx', import.meta.url),
  'utf8',
);

assert.match(submissionRoute, /request\.body\.getReader\(\)/, 'public submissions must stream request bodies');
assert.match(submissionRoute, /totalBytes > 12_000/, 'public submissions must enforce the byte limit while reading');
assert.match(moderationRoute, /count: 'exact'/, 'moderation API must return the total record count');
assert.match(moderationRoute, /\.range\(from, from \+ pageSize - 1\)/, 'moderation API must paginate records');
assert.match(moderationUi, /Penyenaraian digantung/, 'moderation UI must show suspended listings');
assert.match(moderationUi, /Aktifkan semula/, 'moderation UI must allow reinstatement of suspended listings');
const db = new PGlite();
const actor = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const residentBusiness = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const nonResidentBusiness = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const pendingBusiness = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TABLE public.editorial_roles (
      user_id uuid NOT NULL,
      role text NOT NULL,
      status text NOT NULL
    );
  `);

  await db.exec(migration);
  const categories = await db.query('SELECT count(*)::int AS count FROM public.business_categories');
  assert.equal(categories.rows[0].count, 12, 'the directory must seed twelve top-level categories');

  await db.query('INSERT INTO auth.users (id) VALUES ($1)', [actor]);
  await db.query(
    "INSERT INTO public.editorial_roles (user_id, role, status) VALUES ($1, 'chief_editor', 'active')",
    [actor],
  );
  await db.query(`
    INSERT INTO public.businesses (
      id, slug, name, description, category_id, business_type, district, locality,
      whatsapp, contact_name, contact_phone, claims_bukit_kepayang_resident
    ) VALUES
      ($1, 'resident-shop', 'Resident Shop', 'A verified local business with products and services for residents.', 'food-drink', 'physical', 'Seremban', 'Bukit Kepayang', '+60123456789', 'Owner One', '+60123456789', true),
      ($2, 'other-shop', 'Other Shop', 'A business with no verified Bukit Kepayang residency claim.', 'retail', 'online', 'Seremban', 'Senawang', '+60198765432', 'Owner Two', '+60198765432', false),
      ($3, 'pending-shop', 'Pending Shop', 'A pending business which must remain hidden from public directory visitors.', 'retail', 'physical', 'Seremban', 'Rasah', '+60111222333', 'Owner Three', '+60111222333', false)
  `, [residentBusiness, nonResidentBusiness, pendingBusiness]);

  // Only an active editorial chief can call the RPC, and a community badge
  // can only be assigned when the applicant actually submitted the claim.
  await db.exec('SET ROLE service_role');
  await db.query(
    'SELECT public.set_business_verification_status($1, $2, $3, $4)',
    [residentBusiness, 'verified', actor, true],
  );
  await assert.rejects(
    () => db.query(
      'SELECT public.set_business_verification_status($1, $2, $3, $4)',
      [nonResidentBusiness, 'verified', actor, true],
    ),
    /resident claim must be submitted/i,
  );
  await db.query(
    'SELECT public.set_business_verification_status($1, $2, $3, $4)',
    [nonResidentBusiness, 'verified', actor, false],
  );
  await db.query(
    'SELECT public.set_business_verification_status($1, $2, $3, $4)',
    [residentBusiness, 'suspended', actor, true],
  );
  await db.exec('RESET ROLE');
  const suspendedRows = await db.query(
    "SELECT verification_status FROM public.businesses WHERE id = $1",
    [residentBusiness],
  );
  assert.equal(suspendedRows.rows[0].verification_status, 'suspended');
  await db.exec('SET ROLE service_role');
  await db.query(
    'SELECT public.set_business_verification_status($1, $2, $3, $4)',
    [residentBusiness, 'verified', actor, true],
  );
  await db.exec('RESET ROLE');

  const audit = await db.query('SELECT count(*)::int AS count FROM public.business_verification_audit');
  assert.equal(audit.rows[0].count, 4, 'every verification, suspension and reinstatement decision must be recorded atomically');

  await db.exec('SET ROLE anon');
  const publicRows = await db.query(
    'SELECT slug, is_bukit_kepayang_resident FROM public.businesses ORDER BY slug',
  );
  assert.equal(publicRows.rows.length, 2, 'only verified business profiles are visible to anon');
  assert.ok(!publicRows.rows.some((row) => row.slug === 'pending-shop'), 'pending applications must stay hidden from public visitors');
  assert.equal(
    publicRows.rows.find((row) => row.slug === 'resident-shop').is_bukit_kepayang_resident,
    true,
    'approved local resident badge is visible on the public profile',
  );
  assert.equal(
    publicRows.rows.find((row) => row.slug === 'other-shop').is_bukit_kepayang_resident,
    false,
    'a business without an approved local claim does not receive the badge',
  );
  await assert.rejects(
    () => db.query('SELECT contact_phone FROM public.businesses'),
    /permission denied/i,
    'public API roles must not read private applicant phone numbers',
  );
  await assert.rejects(
    () => db.query('SELECT claims_bukit_kepayang_resident FROM public.businesses'),
    /permission denied/i,
    'public API roles must not read unverified resident claims',
  );
  await assert.rejects(
    () => db.query(
      'SELECT public.set_business_verification_status($1, $2, $3, $4)',
      [residentBusiness, 'suspended', actor, true],
    ),
    /permission denied/i,
    'anon must not execute editorial verification RPC',
  );
  await db.exec('RESET ROLE');

  // The migration is safe to replay: category seed and policy/function setup
  // are idempotent and existing business rows are retained.
  await db.exec(migration);
  const replay = await db.query('SELECT count(*)::int AS count FROM public.businesses');
  assert.equal(replay.rows[0].count, 3, 'migration replay must preserve submitted businesses');

  console.log('PASS: business directory migration executes on PostgreSQL fixture');
  console.log('PASS: public RLS reveals only verified profiles and no private applicant fields');
  console.log('PASS: active editor RPC verifies claims and writes an audit record');
  console.log('PASS: suspended listings can be reinstated with an audit trail');
  console.log('PASS: submission body limit, moderation pagination and suspended UI contracts');
  console.log('PASS: migration replay is idempotent');
} finally {
  await db.close();
}
