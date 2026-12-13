import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const policySql = await readFile(new URL('../supabase/production/0005_bbk_internal_tables_deny_api_policy.sql', import.meta.url), 'utf8');
const privateRpcSql = await readFile(new URL('../supabase/production/0006_bbk_security_definer_private_wrappers.sql', import.meta.url), 'utf8');

const internalTables = [
  'editorial_auth_outbox',
  'editorial_complaint_notification_outbox',
  'editorial_install_manifest',
  'editorial_journalist_slots',
];
for (const table of internalTables) {
  assert.ok(policySql.includes(table), `default-deny migration must include ${table}`);
  assert.ok(policySql.includes(`bbk_deny_api_roles_${table}`), `policy name must be specific to ${table}`);
}
assert.match(policySql, /FOR ALL TO anon, authenticated USING \(false\) WITH CHECK \(false\)/);
assert.match(policySql, /has_table_privilege\('anon'/);
assert.match(policySql, /has_table_privilege\('authenticated'/);
assert.match(policySql, /'service_role'/);
assert.ok(policySql.includes('bbk_internal_api_deny_postflight'));

const publicInstallWrapper = privateRpcSql.match(/CREATE OR REPLACE FUNCTION public\.bbk_editorial_install_ready\(\)[\s\S]*?\$function\$;/);
const publicAssignmentWrapper = privateRpcSql.match(/CREATE OR REPLACE FUNCTION public\.bbk_update_assigned_assignment\([\s\S]*?\$function\$;/);
assert.ok(publicInstallWrapper, 'public installation RPC wrapper exists');
assert.ok(publicAssignmentWrapper, 'public assignment RPC wrapper exists');
assert.match(publicInstallWrapper[0], /SECURITY INVOKER/);
assert.match(publicAssignmentWrapper[0], /SECURITY INVOKER/);
assert.doesNotMatch(publicInstallWrapper[0], /SECURITY DEFINER/);
assert.doesNotMatch(publicAssignmentWrapper[0], /SECURITY DEFINER/);

for (const helper of [
  'bbk_internal.bbk_editorial_install_ready_impl()',
  'bbk_internal.bbk_update_assigned_assignment_impl(text,text)',
]) {
  assert.ok(privateRpcSql.includes(`ALTER FUNCTION ${helper} OWNER TO postgres`));
  assert.ok(privateRpcSql.includes(`GRANT EXECUTE ON FUNCTION ${helper}`));
}
assert.match(privateRpcSql, /SECURITY DEFINER/);
assert.match(privateRpcSql, /SET search_path TO 'pg_catalog'/);
assert.match(privateRpcSql, /bbk_internal\.is_bbk_chief_editor\(\)/);
assert.match(privateRpcSql, /bbk_internal\.is_bbk_journalist\(\)/);
assert.match(privateRpcSql, /p_status NOT IN \('in_coverage','submitted'\)/);
assert.match(privateRpcSql, /assigned_to = v_user_id/);
assert.match(privateRpcSql, /FROM PUBLIC, anon, service_role/);

console.log('PASS: four internal tables have explicit deny-all RLS policies for anon/authenticated.');
console.log('PASS: no direct API table grants are added; service-role access remains unchanged.');
console.log('PASS: public editorial RPC endpoints are SECURITY INVOKER.');
console.log('PASS: private privileged helpers have fixed search_path and authenticated-only EXECUTE.');
console.log('PASS: journalist assignment updates remain restricted by role, allowed status and assigned user id.');
