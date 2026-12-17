import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrations = [
  ['0001_editorial_bootstrap.sql', '20261206130000_bbk_editorial_staging_bootstrap.sql'],
  ['0002_editorial_staging_bootstrap_and_recovery.sql', '20261207083702_editorial_staging_bootstrap_and_recovery.sql'],
  ['0003_mvp_public_projection.sql', '20261207095402_bbk_mvp_public_projection.sql'],
  ['0004_editorial_rbac_onboarding_succession.sql', '20261208000000_bbk_editorial_rbac_onboarding_succession.sql'],
  ['0005_fix_initial_chief_service_role_bootstrap.sql', '20261208010000_fix_initial_chief_service_role_bootstrap.sql'],
  ['20261208051151_bbk_newsroom_media_editor_policies.sql', '20261208051151_bbk_newsroom_media_editor_policies.sql'],
  ['20261208060000_bbk_public_complaint_portal.sql', '20261208060000_bbk_public_complaint_portal.sql'],
  ['20261208070000_bbk_manage_editorial_complaint_acl.sql', '20261208070000_bbk_manage_editorial_complaint_acl.sql'],
  ['20261208080000_bbk_staging_recovery_cleanup_acl.sql', '20261208080000_bbk_staging_recovery_cleanup_acl.sql'],
  ['20261209212120_editorial_homepage_visual_layout.sql', '20261209212120_editorial_homepage_visual_layout.sql'],
  ['20261209213418_restore_orphaned_chief_acceptance_fixture.sql', '20261209213418_restore_orphaned_chief_acceptance_fixture.sql'],
  ['20261210004416_public_article_byline_projection.sql', '20261210004416_public_article_byline_projection.sql'],
  ['20261210044143_service_role_article_source_count.sql', '20261210044143_service_role_article_source_count.sql'],
  ['20261210115159_editorial_complaint_notification_outbox.sql', '20261210115159_editorial_complaint_notification_outbox.sql'],
  ['20261211003054_bbk_newsroom_control_modules.sql', '20261211003054_bbk_newsroom_control_modules.sql'],
  ['20261211003109_bbk_published_homepage_layout.sql', '20261211003109_bbk_published_homepage_layout.sql'],
  ['20261211003218_bbk_calendar_events_module.sql', '20261211003218_bbk_calendar_events_module.sql'],
  ['20261211003654_bbk_homepage_layout_policy_precision.sql', '20261211003654_bbk_homepage_layout_policy_precision.sql'],
  ['20261211003821_bbk_newsroom_module_privilege_hardening.sql', '20261211003821_bbk_newsroom_module_privilege_hardening.sql'],
  ['20261211004216_bbk_editorial_inbox_read_access.sql', '20261211004216_bbk_editorial_inbox_read_access.sql'],
  ['20261211004602_bbk_journalist_assignment_status.sql', '20261211004602_bbk_journalist_assignment_status.sql'],
  ['20261211034500_bbk_fk_supporting_indexes.sql', '20261211034500_bbk_fk_supporting_indexes.sql'],
  ['20261211035000_bbk_identity_upsert_select.sql', '20261211035000_bbk_identity_upsert_select.sql'],
  ['20261211035500_bbk_identity_upsert_update.sql', '20261211035500_bbk_identity_upsert_update.sql'],
  ['20261211042000_bbk_staging_inbox_e2e_cleanup_privilege.sql', '20261211042000_bbk_staging_inbox_e2e_cleanup_privilege.sql'],
  ['20261213062814_bbk_internal_tables_deny_api_policy.sql', '20261213062814_bbk_internal_tables_deny_api_policy.sql'],
  ['20261213063043_bbk_security_definer_private_wrappers.sql', '20261213063043_bbk_security_definer_private_wrappers.sql'],
  ['20261217010000_bbk_business_directory.sql', '20261217010000_bbk_business_directory.sql'],
  ['20261217020000_bbk_audience_analytics_dimensions.sql', '20261217020000_bbk_audience_analytics_dimensions.sql'],
];

assert.equal(migrations.length, 29, 'the staging source chain must include the BBK business directory and Analytics dimensions migrations');
assert.equal(new Set(migrations.map(([, target]) => target.slice(0, 14))).size, 29,
  'all 29 migration timestamps must be unique and ordered');

const workflow = await readFile('.github/workflows/editorial-staging.yml', 'utf8');
const rbacStart = workflow.indexOf('  apply-rbac-schema:');
const followStart = workflow.indexOf('  apply-followup-migrations:');
const deployStart = workflow.indexOf('  deploy-and-e2e:');
assert.ok(rbacStart >= 0 && followStart > rbacStart && deployStart > followStart,
  'workflow must contain RBAC, follow-up and deploy jobs in order');

const rbacJob = workflow.slice(rbacStart, followStart);
const followUpJob = workflow.slice(followStart, deployStart);
const deployJob = workflow.slice(deployStart);

assert.match(workflow, /- dry-run-followup-migrations/,
  'manual workflow_dispatch must expose a read-only dry-run operation');
assert.match(workflow, /- apply-followup-migrations/,
  'manual workflow_dispatch must expose the follow-up migration operation');
assert.match(rbacJob, /inputs\.operation == 'apply-rbac-schema'/,
  'the prefix job is reserved for a fresh staging bootstrap');
assert.doesNotMatch(rbacJob, /inputs\.operation == 'deploy-and-e2e'/,
  'deploy must not try to re-run the prefix-only migration set');
assert.doesNotMatch(followUpJob, /^\s+needs:/m,
  'the full chain must be runnable independently against an already bootstrapped staging project');
assert.match(followUpJob, /inputs\.operation == 'dry-run-followup-migrations'/,
  'the full chain must support a non-mutating dry-run operation');
assert.match(followUpJob, /inputs\.operation == 'apply-followup-migrations'/);
assert.match(followUpJob, /inputs\.operation == 'deploy-and-e2e'/);
assert.match(followUpJob, /npm run test:staging:migration-chain/,
  'the complete source/workflow mapping must be checked before any remote command');
assert.ok(followUpJob.includes('if [ "${{ inputs.operation }}" = \'dry-run-followup-migrations\' ]; then'),
  'the dry-run operation must skip the database write command');
assert.match(followUpJob, /db push[^\n]*--dry-run/,
  'the full migration chain must be dry-run before apply');
assert.match(followUpJob, /db push[^\n]*--yes/,
  'the workflow must apply only after the dry-run succeeds');
assert.ok(followUpJob.indexOf('--dry-run') < followUpJob.lastIndexOf('--yes'),
  'dry-run must occur before the write command');
assert.match(deployJob, /needs: apply-followup-migrations/,
  'deployment must depend on full migration reconciliation');

for (const [sourceName, targetName] of migrations.slice(0, 5)) {
  const copy = `cp supabase/staging/${sourceName} "$workdir/supabase/migrations/${targetName}"`;
  assert.ok(rbacJob.includes(copy), `RBAC prefix job must include ${targetName}`);
}
let previousCopyIndex = -1;
for (const [sourceName, targetName] of migrations) {
  const copy = `cp supabase/staging/${sourceName} "$workdir/supabase/migrations/${targetName}"`;
  const copyIndex = followUpJob.indexOf(copy);
  assert.ok(copyIndex >= 0, `full-chain job must include ${targetName}`);
  assert.ok(copyIndex > previousCopyIndex, `full-chain job must copy ${targetName} in timestamp order`);
  previousCopyIndex = copyIndex;
}
assert.doesNotMatch(workflow, /cp supabase\/staging\/[^\n]*DRAFT/i,
  'the unused RBAC draft must never enter a migration workdir');

for (const [sourceName] of migrations) {
  const source = await readFile(`supabase/staging/${sourceName}`, 'utf8');
  assert.ok(source.trim().length > 0, `migration source is present: ${sourceName}`);
}

for (const file of [
  '20261208051151_bbk_newsroom_media_editor_policies.sql',
  '20261208060000_bbk_public_complaint_portal.sql',
  '20261208070000_bbk_manage_editorial_complaint_acl.sql',
  '20261208080000_bbk_staging_recovery_cleanup_acl.sql',
]) {
  const source = await readFile(`supabase/staging/${file}`, 'utf8');
  assert.match(source, /RECONSTRUCTED SOURCE/i,
    `${file} must retain its provenance warning; it is not claimed as the original historical byte sequence`);
}

const storageGuard = await readFile(
  'supabase/staging/20261208051151_bbk_newsroom_media_editor_policies.sql', 'utf8',
);
assert.match(storageGuard, /pg_catalog\.pg_policies/);
assert.match(storageGuard, /bbk_newsroom_media_editor_select/);
assert.match(storageGuard, /bbk_newsroom_media_editor_insert/);
assert.match(storageGuard, /bbk_newsroom_media_editor_update/);
assert.match(storageGuard, /bbk_newsroom_media_editor_delete/);
assert.doesNotMatch(storageGuard, /^\s*CREATE\s+POLICY\b/im,
  'Storage policy migration is verification-only; policies stay in Supabase Dashboard');

const dashboardPolicies = await readFile('supabase/staging/storage_policies_editorial.sql', 'utf8');
assert.match(dashboardPolicies, /Supabase Dashboard/i);
assert.match(dashboardPolicies, /CREATE POLICY bbk_newsroom_media_editor_select/i);
assert.match(dashboardPolicies, /CREATE POLICY bbk_newsroom_media_editor_insert/i);
assert.match(dashboardPolicies, /CREATE POLICY bbk_newsroom_media_editor_update/i);
assert.match(dashboardPolicies, /CREATE POLICY bbk_newsroom_media_editor_delete/i);

console.log('PASS: all 29 staging migration sources have unique timestamps and ordered workflow mappings');
console.log('PASS: new staging prefix and full follow-up chain are separate, manually gated operations');
console.log('PASS: Storage policies remain Dashboard-owned and the migration only verifies the four exact policies');
const fkIndexMigration = await readFile('supabase/staging/20261211034500_bbk_fk_supporting_indexes.sql', 'utf8');
for (const indexName of [
  'editorial_auth_outbox_invitation_id_idx',
  'editorial_auth_outbox_user_id_idx',
  'editorial_homepage_layout_updated_by_idx',
  'editorial_invitations_accepted_user_id_idx',
  'editorial_invitations_created_by_idx',
  'editorial_reviews_editor_user_id_idx',
  'editorial_role_audit_actor_user_id_idx',
  'editorial_role_audit_invitation_id_idx',
  'editorial_role_audit_subject_user_id_idx',
  'editorial_site_content_updated_by_idx',
]) {
  assert.match(fkIndexMigration, new RegExp('CREATE\\s+INDEX\\s+IF\\s+NOT\\s+EXISTS\\s+' + indexName + '\\b', 'i'),
    'FK supporting index is present: ' + indexName);
}
assert.match(fkIndexMigration, /^BEGIN;/m, 'the migration must wrap index creation in a transaction');
assert.match(fkIndexMigration, /COMMIT;\s*$/);
assert.doesNotMatch(fkIndexMigration, /\b(DROP|TRUNCATE|GRANT|REVOKE)\b/i,
  'the FK-index migration must remain additive and must not change data or privileges');

console.log('PASS: reconstructed migrations retain explicit provenance warnings');

const identityUpsertGrant = await readFile(
  'supabase/staging/20261211035000_bbk_identity_upsert_select.sql', 'utf8',
);
assert.ok(identityUpsertGrant.includes('GRANT SELECT ON TABLE public.editorial_brand_settings TO authenticated;'),
  'authenticated editor needs table-level SELECT for the identity API UPSERT conflict/returning path');
const normalizedIdentityGrant = identityUpsertGrant.toUpperCase();
assert.ok(!normalizedIdentityGrant.includes('DISABLE ROW LEVEL SECURITY')
  && !normalizedIdentityGrant.includes('DROP POLICY')
  && !normalizedIdentityGrant.includes('GRANT ALL'),
  'identity upsert repair must retain RLS and must not broaden write privileges');
const inboxCleanupGrant = await readFile(
  'supabase/staging/20261211042000_bbk_staging_inbox_e2e_cleanup_privilege.sql', 'utf8',
);
assert.match(inboxCleanupGrant, /GRANT DELETE ON TABLE public\.editorial_complaint_notification_outbox TO service_role;/);
assert.match(inboxCleanupGrant, /REVOKE DELETE ON TABLE public\.editorial_complaint_notification_outbox\s+FROM PUBLIC, anon, authenticated;/);
assert.doesNotMatch(inboxCleanupGrant, /GRANT DELETE[^;]+TO (PUBLIC|anon|authenticated)/i,
  'only the staging service_role may delete E2E notification outbox rows');

const analyticsDimensionsMigration = await readFile('supabase/staging/20261217020000_bbk_audience_analytics_dimensions.sql', 'utf8');
for (const column of ['referrer_host', 'traffic_source', 'country_code', 'device_type']) {
  assert.match(analyticsDimensionsMigration, new RegExp('ADD COLUMN IF NOT EXISTS ' + column + '\\b'),
    'Analytics dimension migration adds the required column: ' + column);
}
for (const indexName of [
  'editorial_analytics_events_source_created_idx',
  'editorial_analytics_events_country_created_idx',
  'editorial_analytics_events_device_created_idx',
]) {
  assert.match(analyticsDimensionsMigration, new RegExp('CREATE\\s+INDEX\\s+IF\\s+NOT\\s+EXISTS\\s+' + indexName + '\\b'),
    'Analytics dimension index is present: ' + indexName);
}
assert.match(analyticsDimensionsMigration, /traffic_source IN \('direct','facebook','instagram','whatsapp','google','bing','youtube','x','other','unknown'\)/);
assert.match(analyticsDimensionsMigration, /device_type IN \('mobile','tablet','desktop','unknown'\)/);
assert.match(analyticsDimensionsMigration, /country_code IS NULL OR country_code ~ '\^\[A-Z\]\{2\}\
assert.match(businessDirectoryMigration, /verification_status = 'verified'/i);
assert.match(businessDirectoryMigration, /REVOKE ALL ON TABLE public\.businesses FROM PUBLIC, anon, authenticated/i);
assert.match(businessDirectoryMigration, /GRANT SELECT \([\s\S]*?is_featured[\s\S]*?\) ON TABLE public\.businesses TO anon, authenticated/i);
assert.doesNotMatch(businessDirectoryMigration, /CREATE TABLE IF NOT EXISTS public\.(orders|payments|carts)/i,
  'directory-first migration must not activate checkout, orders or payments');

assert.match(businessDirectoryMigration, /CREATE TABLE IF NOT EXISTS public\.business_verification_audit/i);
assert.match(businessDirectoryMigration, /claims_bukit_kepayang_resident boolean not null default false/i);
assert.match(businessDirectoryMigration, /is_bukit_kepayang_resident boolean not null default false/i);
assert.match(businessDirectoryMigration, /CREATE OR REPLACE FUNCTION public\.set_business_verification_status/i);
assert.match(businessDirectoryMigration, /GRANT EXECUTE ON FUNCTION public\.set_business_verification_status\(uuid,text,uuid,boolean\) TO service_role/i);
assert.match(businessDirectoryMigration, /REVOKE ALL ON FUNCTION public\.set_business_verification_status\(uuid,text,uuid,boolean\) FROM public, anon, authenticated/i);
const identityUpdateGrant = await readFile(
  'supabase/staging/20261211035500_bbk_identity_upsert_update.sql', 'utf8',
);
assert.ok(identityUpdateGrant.includes('GRANT UPDATE ON TABLE public.editorial_brand_settings TO authenticated;'),
  'PostgREST upsert conflict handling requires table-level UPDATE for authenticated editors');


/);
const businessDirectoryMigration = await readFile('supabase/staging/20261217010000_bbk_business_directory.sql', 'utf8');
assert.match(businessDirectoryMigration, /CREATE TABLE IF NOT EXISTS public\.businesses/i);
assert.match(businessDirectoryMigration, /verification_status = 'verified'/i);
assert.match(businessDirectoryMigration, /REVOKE ALL ON TABLE public\.businesses FROM PUBLIC, anon, authenticated/i);
assert.match(businessDirectoryMigration, /GRANT SELECT \([\s\S]*?is_featured[\s\S]*?\) ON TABLE public\.businesses TO anon, authenticated/i);
assert.doesNotMatch(businessDirectoryMigration, /CREATE TABLE IF NOT EXISTS public\.(orders|payments|carts)/i,
  'directory-first migration must not activate checkout, orders or payments');

assert.match(businessDirectoryMigration, /CREATE TABLE IF NOT EXISTS public\.business_verification_audit/i);
assert.match(businessDirectoryMigration, /claims_bukit_kepayang_resident boolean not null default false/i);
assert.match(businessDirectoryMigration, /is_bukit_kepayang_resident boolean not null default false/i);
assert.match(businessDirectoryMigration, /CREATE OR REPLACE FUNCTION public\.set_business_verification_status/i);
assert.match(businessDirectoryMigration, /GRANT EXECUTE ON FUNCTION public\.set_business_verification_status\(uuid,text,uuid,boolean\) TO service_role/i);
assert.match(businessDirectoryMigration, /REVOKE ALL ON FUNCTION public\.set_business_verification_status\(uuid,text,uuid,boolean\) FROM public, anon, authenticated/i);
const identityUpdateGrant = await readFile(
  'supabase/staging/20261211035500_bbk_identity_upsert_update.sql', 'utf8',
);
assert.ok(identityUpdateGrant.includes('GRANT UPDATE ON TABLE public.editorial_brand_settings TO authenticated;'),
  'PostgREST upsert conflict handling requires table-level UPDATE for authenticated editors');


