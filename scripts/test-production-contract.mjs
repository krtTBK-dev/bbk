import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { editorialRbacV2Enabled } from '../lib/editorial/features.ts';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

assert.equal(editorialRbacV2Enabled(undefined), false, 'second-phase RBAC must default off');
assert.equal(editorialRbacV2Enabled('false'), false);
assert.equal(editorialRbacV2Enabled('true'), true);

const baseline = await read('supabase/candidates/0004_editorial_baseline_hardened.sql');
const coreRpcNames = [
  'save_editorial_change',
  'delete_editorial_article',
  'save_editorial_category',
  'deactivate_editorial_category',
  'save_editorial_site_content',
];
for (const name of coreRpcNames) {
  assert.match(baseline, new RegExp(`CREATE FUNCTION public\\.${name}\\(`, 'i'), `production baseline must define ${name}`);
}

const phaseTwoRoutes = [
  'app/api/editorial/team/route.ts',
  'app/api/editorial/journalist/articles/route.ts',
  'app/api/editorial/onboarding/route.ts',
  'app/api/internal/editorial-bootstrap/route.ts',
  'app/api/internal/editorial-chief-status/route.ts',
  'app/api/internal/editorial-outbox/route.ts',
];
for (const route of phaseTwoRoutes) {
  const source = await read(route);
  assert.match(source, /editorialRbacV2Enabled\(\)/, `${route} must fail closed when phase-two schema is absent`);
}

const production = await read('cloudflare/wrangler.production.jsonc');
const staging = await read('wrangler.jsonc');
assert.match(production, /"BBK_EDITORIAL_RBAC_V2":\s*"false"/, 'production must default to baseline-only Chief Editor mode');
assert.match(staging, /"BBK_EDITORIAL_RBAC_V2":\s*"true"/, 'staging may enable phase-two RBAC only with its matching schema');

const workflow = await read('.github/workflows/bbk-production-deploy.yml');
assert.match(workflow, /refs\/heads\/arena\/645367b9-bbk/, 'production deploy must be restricted to this owner-approved branch');
assert.match(workflow, /BBK-PRODUCTION-DEPLOY/, 'production deploy requires its explicit dispatch confirmation');
assert.match(workflow, /BBK_EDITORIAL_RBAC_V2:\s*"false"/, 'production deploy must stay baseline-only');
assert.match(workflow, /NEXT_PUBLIC_SUPABASE_URL:\s*https:\/\/mplzoqudbzrevhehghbc\.supabase\.co/, 'production must connect only to the pinned BBK Supabase project');
assert.match(workflow, /NEXT_PUBLIC_SUPABASE_ANON_KEY:\s*\$\{\{ secrets\.BBK_PRODUCTION_SUPABASE_ANON_KEY \}\}/, 'production deploy must require the publishable Supabase key');
assert.match(workflow, /bbk\.krtbukitkepayang\.workers\.dev/, 'production deploy must pin the intended Worker hostname');
assert.match(workflow, /khazanah-hijau-di-tengah-pembangunan/, 'production smoke checks must prove the existing public edition is present');
assert.doesNotMatch(workflow, /SUPABASE_SERVICE_ROLE_KEY|BBK_PRODUCTION_SUPABASE_SERVICE_ROLE_KEY/, 'production Worker must not receive a service-role key');

const shell = await read('components/admin/admin-shell.tsx');
assert.match(shell, /nav\.filter\(\(item\) => item\.id !== 'team'\)/, 'team UI must be hidden in baseline-only mode');
const editorAccess = await read('lib/supabase/editor-access.ts');
assert.match(editorAccess, /if \(!advancedRbacEnabled\)/, 'editor access must branch on the active schema mode');
assert.match(editorAccess, /\.select\('role'\)/, 'baseline Chief auth must not request a missing status column');
assert.match(editorAccess, /krtbukitkepayang@gmail\.com/, 'baseline Chief fallback must be bound to the official editor email');
const authActions = await read('app/auth/actions.ts');
assert.match(authActions, /getEditorialDestination/, 'sign-in and password reset must use schema-aware access resolution');
console.log('Production contract: PASS — 0004 RPCs and role-only Chief access match; phase-two routes fail closed; production Worker is pinned without service-role credentials.');
