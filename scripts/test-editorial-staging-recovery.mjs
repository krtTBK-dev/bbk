import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { articleSlugFilterForRun, runArticleSlugFilterMatches } from './editorial-staging-recovery-utils.mjs';

const runner = await readFile(new URL('./run-editorial-staging-e2e.mjs', import.meta.url), 'utf8');
const provisioner = await readFile(new URL('./provision-editorial-staging-acceptance.mjs', import.meta.url), 'utf8');
const workflowSpec = await readFile(new URL('../e2e/editorial-workflow.spec.ts', import.meta.url), 'utf8');
const newsroom = await readFile(new URL('../context/newsroom.tsx', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/staging/20261208080000_bbk_staging_recovery_cleanup_acl.sql', import.meta.url), 'utf8');
const workflow = await readFile(new URL('../.github/workflows/editorial-staging.yml', import.meta.url), 'utf8');
const playwrightConfig = await readFile(new URL('../playwright.config.ts', import.meta.url), 'utf8');
const complaintSpec = await readFile(new URL('../e2e/complaint-portal.spec.ts', import.meta.url), 'utf8');
const sessionSafety = await readFile(new URL('./staging-auth-session-safety.mjs', import.meta.url), 'utf8');
const stagingPreflight = await readFile(new URL('./ci/staging-acceptance-preflight.mjs', import.meta.url), 'utf8');
const stagingMediaTest = await readFile(new URL('./test-editorial-staging-media.mjs', import.meta.url), 'utf8');
const supabaseAcceptance = await readFile(new URL('./test-editorial-supabase-acceptance.mjs', import.meta.url), 'utf8');

assert.match(runner, /function serviceRoleHeaders\(key\)\s*\{\s*const headers = \{ apikey: key \};\s*if \(!key\.startsWith\('sb_secret_'\)\) headers\.Authorization = `Bearer \$\{key\}`;/);
assert.match(runner, /requestJson\(`\$\{supabaseUrl\.origin\}\/rest\/v1\/`,\s*\{\s*headers: serviceRoleHeaders\(recoveryServiceKey\)/);
assert.doesNotMatch(runner, /editorial_media\?select=id&limit=0/);
assert.match(runner, /const serviceHeaders = serviceRoleHeaders\(recoveryServiceKey\)/);
assert.match(runner, /cleanup_editorial_staging_test_media[\s\S]*?headers: \{ \.\.\.serviceHeaders, 'content-type': 'application\/json' \}/);
assert.doesNotMatch(runner, /Authorization: `Bearer \$\{recoveryServiceKey\}`/);
assert.match(runner, /recoverRun\(\{[^}]*editorEmail, editorPassword, expectedEditorUserId/s);
assert.match(runner, /auth\/v1\/token\?grant_type=password[\s\S]*?editorEmail, password: editorPassword/);
assert.match(runner, /metadataUser\?\.id !== expectedEditorUserId/);
assert.match(runner, /auth\/v1\/logout\?scope=local/);
assert.match(runner, /revokeStagingTestAccountSessions\([\s\S]*accounts: sessionRevocationAccounts/);
assert.match(provisioner, /revokeStagingTestAccountSessions\([\s\S]*accounts: people/);
assert.match(workflow, /BBK_E2E_ASSISTANT_PASSWORD: \$\{\{ secrets\.BBK_STAGING_ASSISTANT_TEST_PASSWORD \}\}/);
assert.match(complaintSpec, /const adminApi = await pwRequest\.newContext/);
assert.match(complaintSpec, /revokeStagingTestAccountSessions\([\s\S]*accounts,[\s\S]*\)/);
assert.match(complaintSpec, /!serviceKey\.startsWith\('sb_secret_'\)[\s\S]*Authorization/);
assert.doesNotMatch(complaintSpec, /\brequest\.(?:get|post)\([^\n]*serviceHeaders/);
assert.match(stagingPreflight, /serviceRoleApiHeaders\.Authorization = `Bearer \$\{serviceRoleKey\}`/);
assert.match(stagingPreflight, /!serviceRoleKey\.startsWith\('sb_secret_'\)/);
assert.doesNotMatch(stagingPreflight, /Authorization: `Bearer \$\{serviceRoleKey\}`/);
assert.match(stagingPreflight, /revokeStagingTestAccountSessions\([\s\S]*sessionRevocationAccounts/);
assert.match(stagingMediaTest, /revokeStagingTestAccountSessions\([\s\S]*accounts: people/);
assert.match(supabaseAcceptance, /revokeStagingTestAccountSessions\([\s\S]*accounts,[\s\S]*\)/);
assert.match(sessionSafety, /auth\/v1\/logout\?scope=global/);
assert.match(sessionSafety, /grant_type=refresh_token/);
assert.match(sessionSafety, /exact staging project guard failed/);
assert.match(playwrightConfig, /trace:\s*'off'/);
assert.doesNotMatch(workflow, /name: Upload Playwright diagnostics/);
assert.doesNotMatch(workflow, /playwright-results-\$\{\{ github\.run_id \}\}/);
assert.match(runner, /isDeepStrictEqual\(restoredProfile\.body\?\.user_metadata, userMetadata\)/);
assert.equal([...workflowSpec.matchAll(/getByRole\('textbox', \{ name: 'Kandungan', exact: true \}\)/g)].length, 2);
assert.doesNotMatch(workflowSpec, /getByLabel\('Kandungan'\)/);
assert.equal([...workflowSpec.matchAll(/getByRole\('button', \{ name: 'Semakan editorial', exact: true \}\)/g)].length, 3);
assert.doesNotMatch(workflowSpec, /getByRole\('button', \{ name: 'Semakan editorial' \}\)/);
assert.match(workflowSpec, /const attemptId = `\$\{runId\}-attempt-\$\{testInfo\.retry\}`/);
assert.match(workflowSpec, /const title = `BBK E2E \$\{attemptId\}`/);
assert.match(runner, /articleSlugFilter = articleSlugFilterForRun\(runId\)/);
assert.match(runner, /articleUrl\.searchParams\.set\('deleted_at', 'is\.null'\)/);
assert.match(runner, /articleUrl\.searchParams\.set\('slug', articleSlugFilter\)/);
assert.match(runner, /result\.body\.every\(\(article\) => typeof article\.slug === 'string' && runArticleSlugFilterMatches\(articleSlugFilter, article\.slug\)\)/);
const runId = 'bbk-e2e-0123456789ab';
const articleFilter = articleSlugFilterForRun(runId);
assert.equal(articleFilter, 'like.bbk-e2e-bbk-e2e-0123456789ab*');
for (const slug of [
  'bbk-e2e-bbk-e2e-0123456789ab',
  'bbk-e2e-bbk-e2e-0123456789ab-attempt-0',
  'bbk-e2e-bbk-e2e-0123456789ab-attempt-1',
]) assert.equal(runArticleSlugFilterMatches(articleFilter, slug), true, `recovery filter should include ${slug}`);
assert.equal(runArticleSlugFilterMatches(articleFilter, 'bbk-e2e-bbk-e2e-fedcba987654'), false);
assert.throws(() => articleSlugFilterForRun('unsafe-run-id'), /validated staging E2E run ID/);
assert.doesNotMatch(newsroom, /usePathname/);
for (const endpoint of ['articles', 'site-content', 'categories', 'media', 'reviews']) {
  assert.ok(newsroom.includes(`/api/editorial/${endpoint}`), `NewsroomProvider sync should fetch ${endpoint}`);
}
assert.match(workflowSpec, /page\.waitForRequest\(isSignInAction/);
assert.match(workflowSpec, /page\.waitForResponse\(\(response\) => isSignInAction\(response\.request\(\)\)/);
assert.match(workflowSpec, /const articleRequestRecords: Array/);
assert.match(workflowSpec, /\.filter\(\(record\) => signInActionResponseSequence !== null && record\.sequence > signInActionResponseSequence\)/);
assert.match(workflowSpec, /requestUrl\.pathname === '\/api\/editorial\/articles'/);
assert.match(workflowSpec, /page\.on\('request', captureRequest\);[\s\S]*await page\.goto\(/);
assert.match(workflowSpec, /browserUrlAtRequest: safeBrowserUrl\(\)/);
assert.doesNotMatch(workflowSpec, /new URL\(page\.url\(\)\)\.pathname\.startsWith\('\/admin'\)/);
for (const diagnostic of ['actionResponseStatus', 'actionResponseSequence', 'actionResponseContentType', 'actionRedirectRoute', 'sessionCookieNamesBefore', 'sessionCookieNamesAdded', 'finalLoginError', 'loginMessage', 'failedRequestErrors', 'editorialArticleGets', 'before_server_action_response', 'after_server_action_response']) {
  assert.ok(workflowSpec.includes(diagnostic), `safe login diagnostics should include ${diagnostic}`);
}
const safeLoginDiagnostic = workflowSpec.slice(workflowSpec.indexOf('    const diagnostic = {'), workflowSpec.indexOf('    console.log(`E2E sign-in diagnostics'));
assert.doesNotMatch(safeLoginDiagnostic, /password|access_token|cookie\.value/i);
assert.match(workflowSpec, /No GET \/api\/editorial\/articles was captured[\s\S]*Sign-in\/request diagnostics: \$\{JSON\.stringify\(lastSignInDiagnostic\)\}/);
assert.match(workflowSpec, /chiefEditorPayload\.source[\s\S]*?toBe\('supabase-editorial'\)/);
assert.match(workflowSpec, /article\.id === articleId && article\.status === 'pending_review'/);
assert.match(workflowSpec, /received \$\{JSON\.stringify\(returnedArticleIds\)\}/);
assert.match(workflowSpec, /const pendingReviewArticle = page\.getByRole\('button', \{ name: new RegExp\(title\) \}\)/);
assert.match(workflowSpec, /pendingReviewArticle\.click\(\)/);
assert.ok(workflowSpec.includes("page.locator('.review-editor-panel .status-badge')).toHaveText('Menunggu semakan')"));

assert.match(migration, /SECURITY DEFINER\s+SET search_path = pg_catalog/);
assert.doesNotMatch(migration, /request\.jwt\.claim\.role/);
assert.match(migration, /p_run_id IS NULL OR p_run_id !~ '\^bbk-e2e-\[a-f0-9\]\{12\}\$'/);
assert.match(migration, /DELETE FROM public\.editorial_media AS m[\s\S]*?WHERE m\.payload->>'name' LIKE \('BBK E2E Media ' \|\| p_run_id \|\| '%'\)/);
assert.match(migration, /ALTER FUNCTION public\.cleanup_editorial_staging_test_media\(text\) OWNER TO postgres/);
assert.match(migration, /REVOKE ALL PRIVILEGES ON FUNCTION public\.cleanup_editorial_staging_test_media\(text\)\s+FROM PUBLIC, anon, authenticated, service_role/);
assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.cleanup_editorial_staging_test_media\(text\) TO service_role/);
assert.match(workflow, /20261208080000_bbk_staging_recovery_cleanup_acl\.sql/);

console.log('PASS staging recovery contract: valid root API probe, sb_secret/legacy headers, scoped claim-independent cleanup RPC and service_role-only ACL');
