import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { assertEditorialAppRuntimeIdentity, assertSafeEditorialStagingTarget } from '../lib/editorial/staging-target-guard.mjs';
import { articleSlugFilterForRun, runArticleSlugFilterMatches } from './editorial-staging-recovery-utils.mjs';
import { revokeStagingTestAccountSessions } from './staging-auth-session-safety.mjs';

const productionRef = 'mplzoqudbzrevhehghbc';
const productionWorkerHost = 'bbk.krtbukitkepayang.workers.dev';
const approvalText = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';
const recoveryFile = path.join(process.cwd(), '.bbk-editorial-staging-recovery.json');

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function serviceRoleHeaders(key) {
  const headers = { apikey: key };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  return headers;
}

function assertServiceRoleKeyClaims(key, expectedRef) {
  const parts = key.split('.');
  if (parts.length !== 3) return; // Opaque sb_secret keys are checked against the PostgREST API root below.
  let claims;
  try { claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); }
  catch { throw new Error('The staging recovery credential is malformed.'); }
  const keyRef = claims.ref ?? claims.project_ref;
  if ((claims.role && claims.role !== 'service_role') || (keyRef && keyRef !== expectedRef)) {
    throw new Error('The recovery credential is not a service-role key for the pinned staging project.');
  }
}

function parseHttpsUrl(name, value) {
  let parsed;
  try { parsed = new URL(value); }
  catch { throw new Error(`${name} must be an HTTPS URL.`); }
  if (parsed.protocol !== 'https:') throw new Error(`${name} must be an HTTPS URL.`);
  return parsed;
}

async function requestJson(url, options = {}) {
  let response;
  try { response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000), ...options }); }
  catch { throw new Error('Non-production acceptance endpoint could not be reached.'); }
  const body = await response.json().catch(() => null);
  return { response, body };
}

function runPlaywright(env) {
  const executable = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return new Promise((resolve) => {
    const child = spawn(executable, ['playwright', 'test', '--config=playwright.config.ts', 'e2e/editorial-workflow.spec.ts'], {
      cwd: process.cwd(), env, stdio: 'inherit',
    });
    let interrupted = false;
    const stopChild = (signal) => {
      interrupted = true;
      child.kill(signal);
    };
    const onInterrupt = () => stopChild('SIGINT');
    const onTerminate = () => stopChild('SIGTERM');
    process.once('SIGINT', onInterrupt);
    process.once('SIGTERM', onTerminate);
    child.once('error', () => resolve(1));
    child.once('exit', (code, signal) => {
      process.removeListener('SIGINT', onInterrupt);
      process.removeListener('SIGTERM', onTerminate);
      resolve(interrupted ? 1 : code ?? (signal ? 1 : 1));
    });
  });
}

async function recoverRun({ supabaseUrl, anonKey, recoveryServiceKey, accessToken, editorEmail, editorPassword, expectedEditorUserId, runId, categorySnapshot, siteContent, userMetadata }) {
  let failed = false;
  const editorHeaders = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };
  const editorJsonHeaders = { ...editorHeaders, 'content-type': 'application/json' };
  const serviceHeaders = serviceRoleHeaders(recoveryServiceKey);
  const fail = (message, status) => {
    failed = true;
    console.error(`RECOVERY FAILURE: ${message}${status ? ` (HTTP ${status})` : ''}.`);
  };

  // Soft-delete only this run's articles before cleaning media that may be referenced by them.
  const articleUrl = new URL('/rest/v1/editorial_articles', supabaseUrl.origin);
  articleUrl.searchParams.set('select', 'id,slug');
  articleUrl.searchParams.set('deleted_at', 'is.null');
  let articleSlugFilter;
  try {
    articleSlugFilter = articleSlugFilterForRun(runId);
    articleUrl.searchParams.set('slug', articleSlugFilter);
  } catch { fail('could not validate this run\'s article cleanup slug filter'); }
  let articles;
  if (articleSlugFilter) {
    try {
      const result = await requestJson(articleUrl, { headers: editorHeaders });
      if (!result.response.ok || !Array.isArray(result.body)) fail('could not enumerate this run\'s article records', result.response.status);
      else if (!result.body.every((article) => typeof article.slug === 'string' && runArticleSlugFilterMatches(articleSlugFilter, article.slug))) {
        fail('article cleanup query returned a record outside this run\'s slug prefix');
      } else articles = result.body;
    } catch { fail('could not enumerate this run\'s article records'); }
  }
  for (const article of articles ?? []) {
    try {
      const result = await requestJson(`${supabaseUrl.origin}/rest/v1/rpc/delete_editorial_article`, {
        method: 'POST', headers: editorJsonHeaders,
        body: JSON.stringify({ p_article_id: article.id, p_note: `Acceptance cleanup for run ${runId}.` }),
      });
      if (!result.response.ok || result.body !== true) fail(`could not soft-delete test article ${article.id}`, result.response.status);
    } catch { fail(`could not soft-delete test article ${article.id}`); }
  }

  // Restore the existing category used by the UI test; no category row is left behind.
  try {
    const categoryUrl = new URL('/rest/v1/editorial_categories', supabaseUrl.origin);
    categoryUrl.searchParams.set('select', 'id,name,slug,bureau_id,description,active,sort_order');
    categoryUrl.searchParams.set('id', `eq.${categorySnapshot.id}`);
    const current = await requestJson(categoryUrl, { headers: editorHeaders });
    if (!current.response.ok || !Array.isArray(current.body) || current.body.length !== 1) {
      fail(`could not read back category ${categorySnapshot.id}`, current.response.status);
    } else {
      const row = current.body[0];
      const currentCategory = {
        id: row.id, name: row.name, slug: row.slug, description: row.description ?? '',
        ...(row.bureau_id ? { bureauId: row.bureau_id } : {}), active: row.active === true, sortOrder: Number(row.sort_order ?? 0),
      };
      if (!isDeepStrictEqual(currentCategory, categorySnapshot)) {
        const restored = await requestJson(`${supabaseUrl.origin}/rest/v1/rpc/save_editorial_category`, {
          method: 'POST', headers: editorJsonHeaders, body: JSON.stringify({ p_category: categorySnapshot }),
        });
        if (!restored.response.ok) fail(`could not restore category ${categorySnapshot.id}`, restored.response.status);
        else {
          const verify = await requestJson(categoryUrl, { headers: editorHeaders });
          const verifiedRow = Array.isArray(verify.body) ? verify.body[0] : null;
          const normalized = verifiedRow && {
            id: verifiedRow.id, name: verifiedRow.name, slug: verifiedRow.slug, description: verifiedRow.description ?? '',
            ...(verifiedRow.bureau_id ? { bureauId: verifiedRow.bureau_id } : {}), active: verifiedRow.active === true, sortOrder: Number(verifiedRow.sort_order ?? 0),
          };
          if (!verify.response.ok || !isDeepStrictEqual(normalized, categorySnapshot)) fail(`category ${categorySnapshot.id} failed recovery verification`, verify.response.status);
        }
      }
    }
  } catch { fail(`could not restore and verify category ${categorySnapshot.id}`); }

  // Remove only media whose unique name begins with this run's marker.
  const mediaUrl = new URL('/rest/v1/editorial_media', supabaseUrl.origin);
  mediaUrl.searchParams.set('select', 'id,payload,deleted_at');
  mediaUrl.searchParams.set('payload->>name', `like.BBK E2E Media ${runId}*`);
  let mediaRows;
  try {
    const result = await requestJson(mediaUrl, { headers: editorHeaders });
    if (!result.response.ok || !Array.isArray(result.body)) fail('could not enumerate this run\'s media records', result.response.status);
    else mediaRows = result.body;
  } catch { fail('could not enumerate this run\'s media records'); }
  let safeToRemoveMediaMetadata = true;
  for (const row of mediaRows ?? []) {
    const storagePath = row.payload?.storagePath;
    if (typeof storagePath !== 'string' || !storagePath.startsWith('editorial/')) {
      fail(`refusing metadata cleanup for test media ${row.id} without a valid editorial/ Storage path`);
      safeToRemoveMediaMetadata = false;
      continue;
    }
    const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
    try {
      const removed = await fetch(`${supabaseUrl.origin}/storage/v1/object/newsroom-media/${encodedPath}`, {
        method: 'DELETE', headers: editorHeaders, signal: AbortSignal.timeout(15_000),
      });
      if (!removed.ok && removed.status !== 404) {
        fail(`could not remove test Storage object ${storagePath}`, removed.status);
        safeToRemoveMediaMetadata = false;
      }
    } catch {
      fail(`could not remove test Storage object ${storagePath}`);
      safeToRemoveMediaMetadata = false;
    }
  }
  if (safeToRemoveMediaMetadata && (mediaRows ?? []).length) {
    try {
      const cleanup = await requestJson(`${supabaseUrl.origin}/rest/v1/rpc/cleanup_editorial_staging_test_media`, {
        method: 'POST', headers: { ...serviceHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ p_run_id: runId }),
      });
      if (!cleanup.response.ok || cleanup.body?.deletedRows !== mediaRows.length) {
        fail(`could not remove and verify all test media metadata for run ${runId}`, cleanup.response.status);
      }
    } catch { fail(`could not remove and verify all test media metadata for run ${runId}`); }
  }

  // The browser test logs the Chief Editor out globally before signing in as Journalist.
  // Re-authenticate only for the Auth metadata restore; keep the original token for DB recovery.
  let metadataAccessToken;
  let metadataAuthHeaders;
  try {
    const metadataLogin = await requestJson(`${supabaseUrl.origin}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email: editorEmail, password: editorPassword }),
    });
    metadataAccessToken = metadataLogin.body?.access_token;
    if (metadataAccessToken) metadataAuthHeaders = { apikey: anonKey, Authorization: `Bearer ${metadataAccessToken}` };
    const metadataUser = metadataLogin.body?.user;
    if (!metadataLogin.response.ok || !metadataAccessToken
        || metadataUser?.email?.toLowerCase() !== editorEmail.toLowerCase()
        || metadataUser?.id !== expectedEditorUserId) {
      const errorCode = typeof metadataLogin.body?.code === 'string'
        ? metadataLogin.body.code
        : typeof metadataLogin.body?.error_code === 'string' ? metadataLogin.body.error_code : 'identity_mismatch';
      fail(`Chief Editor metadata recovery login failed (code ${errorCode})`, metadataLogin.response.status);
    } else {
      const metadataJsonHeaders = { ...metadataAuthHeaders, 'content-type': 'application/json' };
      const currentProfile = await requestJson(`${supabaseUrl.origin}/auth/v1/user`, { headers: metadataAuthHeaders });
      const currentUserMetadata = currentProfile.body?.user_metadata;
      if (!currentProfile.response.ok || !currentUserMetadata || typeof currentUserMetadata !== 'object' || Array.isArray(currentUserMetadata)) {
        const errorCode = typeof currentProfile.body?.code === 'string'
          ? currentProfile.body.code
          : typeof currentProfile.body?.error_code === 'string' ? currentProfile.body.error_code : 'unavailable';
        fail(`could not read current Chief Editor metadata (code ${errorCode})`, currentProfile.response.status);
      } else {
        const restoreMetadata = { ...userMetadata };
        for (const key of Object.keys(currentUserMetadata)) {
          if (!Object.hasOwn(userMetadata, key)) restoreMetadata[key] = null;
        }

        const restoredProfile = await requestJson(`${supabaseUrl.origin}/auth/v1/user`, {
          method: 'PUT', headers: metadataJsonHeaders, body: JSON.stringify({ data: restoreMetadata }),
        });
        if (!restoredProfile.response.ok || !isDeepStrictEqual(restoredProfile.body?.user_metadata, userMetadata)) {
          const errorCode = typeof restoredProfile.body?.code === 'string'
            ? restoredProfile.body.code
            : typeof restoredProfile.body?.error_code === 'string' ? restoredProfile.body.error_code : 'metadata_mismatch';
          fail(`could not restore and verify Chief Editor profile metadata (code ${errorCode})`, restoredProfile.response.status);
        }
      }
    }
  } catch { fail('could not restore and verify Chief Editor profile metadata (code unavailable)'); }
  finally {
    if (metadataAccessToken) {
      try {
        const logout = await requestJson(`${supabaseUrl.origin}/auth/v1/logout?scope=local`, {
          method: 'POST', headers: metadataAuthHeaders,
        });
        if (!logout.response.ok) {
          const errorCode = typeof logout.body?.code === 'string'
            ? logout.body.code
            : typeof logout.body?.error_code === 'string' ? logout.body.error_code : 'unavailable';
          fail(`could not close temporary Chief Editor metadata session (code ${errorCode})`, logout.response.status);
        }
      } catch { fail('could not close temporary Chief Editor metadata session (code unavailable)'); }
    }
  }

  // Restore the complete site-content singleton and read it back; RPC success alone is insufficient.
  try {
    const restoredContent = await requestJson(`${supabaseUrl.origin}/rest/v1/rpc/save_editorial_site_content`, {
      method: 'POST', headers: editorJsonHeaders, body: JSON.stringify({ p_payload: siteContent }),
    });
    if (!restoredContent.response.ok) fail('could not restore original portal settings and announcements', restoredContent.response.status);
    else {
      const verification = await requestJson(`${supabaseUrl.origin}/rest/v1/editorial_site_content?select=payload&id=eq.global`, { headers: editorHeaders });
      if (!verification.response.ok || !Array.isArray(verification.body) || verification.body.length !== 1
          || !isDeepStrictEqual(verification.body[0]?.payload, siteContent)) {
        fail('restored portal settings and announcements do not match the pre-test snapshot', verification.response.status);
      }
    }
  } catch { fail('could not restore and verify original portal settings and announcements'); }

  if (!failed) console.log(`Recovery check passed for test run ${runId}: articles, category, media, profile and portal state handled.`);
  return !failed;
}

async function main() {
  if (process.env.BBK_E2E_STAGING_MUTATION_APPROVAL !== approvalText) {
    throw new Error('Explicit non-production test-data approval is required; no request was sent.');
  }
  const appUrl = parseHttpsUrl('BBK_E2E_APP_URL', required('BBK_E2E_APP_URL'));
  const stagingAppHost = required('BBK_E2E_STAGING_APP_HOST');
  const productionAppHosts = required('BBK_E2E_PRODUCTION_APP_HOSTS').split(',');
  const supabaseUrl = parseHttpsUrl('BBK_E2E_SUPABASE_URL', required('BBK_E2E_SUPABASE_URL'));
  const expectedRef = required('BBK_E2E_PROJECT_REF');
  const expectedWorkerName = required('BBK_E2E_EXPECTED_WORKER_NAME');
  const anonKey = required('BBK_E2E_SUPABASE_ANON_KEY');
  const recoveryServiceKey = required('BBK_E2E_STAGING_RECOVERY_SERVICE_ROLE_KEY');
  assertServiceRoleKeyClaims(recoveryServiceKey, expectedRef);
  const email = required('BBK_E2E_EDITOR_EMAIL');
  const password = required('BBK_E2E_EDITOR_PASSWORD');
  const journalistEmail = required('BBK_E2E_JOURNALIST_EMAIL');
  const journalistPassword = required('BBK_E2E_JOURNALIST_PASSWORD');
  const assistantEmail = required('BBK_E2E_ASSISTANT_EMAIL');
  const assistantPassword = required('BBK_E2E_ASSISTANT_PASSWORD');
  const sessionRevocationAccounts = [
    { role: 'chief_editor', email, password },
    { role: 'assistant_chief_editor', email: assistantEmail, password: assistantPassword },
    { role: 'journalist', email: journalistEmail, password: journalistPassword },
  ];
  const projectRef = assertSafeEditorialStagingTarget({
    appUrl, supabaseUrl, expectedProjectRef: expectedRef, stagingAppHost,
    productionAppHosts, productionProjectRef: productionRef, productionWorkerHost,
  });
  if (expectedWorkerName !== 'bbk-editorial-staging') {
    throw new Error('Staging E2E requires the exact dedicated Worker name.');
  }
  if (email.trim().toLowerCase() === 'krtbukitkepayang@gmail.com') {
    throw new Error('Production Chief identity is forbidden in staging E2E; provide a confirmed staging-only Chief test account.');
  }

  const recoveryOnly = process.env.BBK_E2E_STAGING_RECOVER_ONLY === '1';
  let pendingRecovery = null;
  if (existsSync(recoveryFile)) {
    if (!recoveryOnly) throw new Error('A prior run left a recovery snapshot. Run with BBK_E2E_STAGING_RECOVER_ONLY=1 before starting another test.');
    try { pendingRecovery = JSON.parse(readFileSync(recoveryFile, 'utf8')); }
    catch { throw new Error('The saved recovery snapshot is unreadable; no database request was sent.'); }
    if (pendingRecovery?.projectRef !== expectedRef || !/^bbk-e2e-[a-f0-9]{12}$/.test(pendingRecovery?.runId ?? '')
        || !pendingRecovery?.siteContent || typeof pendingRecovery.siteContent !== 'object'
        || !pendingRecovery?.userMetadata || typeof pendingRecovery.userMetadata !== 'object'
        || !pendingRecovery?.category || typeof pendingRecovery.category !== 'object') {
      throw new Error('The recovery snapshot does not match the selected non-production project or is incomplete; no request was sent.');
    }
  } else if (recoveryOnly) {
    throw new Error('No pending recovery snapshot exists; no database request was sent.');
  }

  if (!recoveryOnly) {
    const appIdentity = await requestJson(`${appUrl.origin}/api/editorial/identity`);
    if (!appIdentity.response.ok) throw new Error('Refusing E2E: the deployed application identity endpoint is unavailable.');
    assertEditorialAppRuntimeIdentity(appIdentity.body, {
      expectedProjectRef: expectedRef, appHost: appUrl.host, productionProjectRef: productionRef,
      expectedWorkerName,
    });
  }

  let accessToken;
  let expectedEditorUserId;
  let originalSiteContent;
  let originalUserMetadata;
  let categorySnapshot;
  const runId = recoveryOnly ? pendingRecovery.runId : `bbk-e2e-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  let testExitCode = 1;
  let cleanupFailed = false;

  try {
    const authResult = await requestJson(`${supabaseUrl.origin}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!authResult.response.ok || !authResult.body?.access_token || !authResult.body.user?.id
        || authResult.body.user?.email?.toLowerCase() !== email.toLowerCase()
        || !authResult.body.user?.email_confirmed_at) {
      throw new Error('The selected non-production project did not confirm the Chief Editor identity.');
    }
    accessToken = authResult.body.access_token;
    expectedEditorUserId = authResult.body.user.id;
    originalUserMetadata = recoveryOnly ? pendingRecovery.userMetadata : authResult.body.user.user_metadata ?? {};
    const headers = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };

    const roleResult = await requestJson(`${supabaseUrl.origin}/rest/v1/editorial_roles?select=role&user_id=eq.${encodeURIComponent(authResult.body.user.id)}`, { headers });
    if (!roleResult.response.ok || !Array.isArray(roleResult.body) || !roleResult.body.some((row) => row.role === 'chief_editor')) {
      throw new Error('The authenticated E2E identity is not a Chief Editor in the selected non-production project.');
    }
    const recoveryProbe = await requestJson(`${supabaseUrl.origin}/rest/v1/`, {
      headers: serviceRoleHeaders(recoveryServiceKey),
    });
    if (!recoveryProbe.response.ok) {
      const errorCode = typeof recoveryProbe.body?.code === 'string'
        ? recoveryProbe.body.code
        : typeof recoveryProbe.body?.error_code === 'string' ? recoveryProbe.body.error_code : 'unavailable';
      throw new Error(`Staging recovery API root probe failed (HTTP ${recoveryProbe.response.status}, code ${errorCode}).`);
    }

    if (recoveryOnly) {
      originalSiteContent = pendingRecovery.siteContent;
      categorySnapshot = pendingRecovery.category;
      console.log('Running recovery-only mode from the saved pre-test snapshot.');
    } else {
      const [contentResult, categoryResult] = await Promise.all([
        requestJson(`${supabaseUrl.origin}/rest/v1/editorial_site_content?select=payload&id=eq.global`, { headers }),
        requestJson(`${supabaseUrl.origin}/rest/v1/editorial_categories?select=id,name,slug,bureau_id,description,active,sort_order&order=sort_order.asc&limit=1`, { headers }),
      ]);
      if (!contentResult.response.ok || !Array.isArray(contentResult.body) || contentResult.body.length !== 1 || !contentResult.body[0]?.payload) {
        throw new Error('Could not capture the original portal content; E2E writes were not started.');
      }
      if (!categoryResult.response.ok || !Array.isArray(categoryResult.body) || !categoryResult.body[0]) {
        throw new Error('Could not capture a category to edit and restore; E2E writes were not started.');
      }
      originalSiteContent = contentResult.body[0].payload;
      const categoryRow = categoryResult.body[0];
      categorySnapshot = {
        id: categoryRow.id, name: categoryRow.name, slug: categoryRow.slug, description: categoryRow.description ?? '',
        ...(categoryRow.bureau_id ? { bureauId: categoryRow.bureau_id } : {}),
        active: categoryRow.active === true, sortOrder: Number(categoryRow.sort_order ?? 0),
      };
      originalUserMetadata = authResult.body.user.user_metadata ?? {};
      writeFileSync(recoveryFile, JSON.stringify({
        projectRef: expectedRef, runId, siteContent: originalSiteContent, userMetadata: originalUserMetadata, category: categorySnapshot,
      }), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    }

    if (recoveryOnly) {
      testExitCode = 0;
    } else {
      const childEnv = {
        ...process.env,
        BBK_E2E_TARGET: 'staging',
        BBK_E2E_STAGING_MUTATION_APPROVAL: approvalText,
        BBK_E2E_APP_URL: appUrl.origin,
        BBK_E2E_LOCAL_URL: appUrl.origin,
        BBK_E2E_PROJECT_REF: expectedRef,
        BBK_E2E_SUPABASE_URL: supabaseUrl.origin,
        BBK_E2E_SUPABASE_ANON_KEY: anonKey,
        BBK_E2E_EDITOR_EMAIL: email,
        BBK_E2E_EDITOR_PASSWORD: password,
        BBK_E2E_JOURNALIST_EMAIL: journalistEmail,
        BBK_E2E_JOURNALIST_PASSWORD: journalistPassword,
        BBK_E2E_RUN_ID: runId,
        BBK_E2E_CATEGORY_SNAPSHOT: JSON.stringify(categorySnapshot),
      };
      delete childEnv.BBK_E2E_STAGING_RECOVERY_SERVICE_ROLE_KEY;
      console.log(`Running editorial UI acceptance for ${runId} against attested staging app and project.`);
      testExitCode = await runPlaywright(childEnv);
    }
  } catch (error) {
    console.error(`Staging E2E preflight/test failed: ${error instanceof Error ? error.message : 'unexpected error'}`);
    testExitCode = 1;
  } finally {
    if (originalSiteContent && originalUserMetadata && accessToken) {
      cleanupFailed = !await recoverRun({
        supabaseUrl, anonKey, recoveryServiceKey, accessToken,
        editorEmail: email, editorPassword: password, expectedEditorUserId,
        runId, categorySnapshot, siteContent: originalSiteContent, userMetadata: originalUserMetadata,
      });
      if (!cleanupFailed) {
        try { unlinkSync(recoveryFile); }
        catch {
          console.error('RECOVERY FAILURE: database content is restored, but the recovery snapshot could not be removed.');
          cleanupFailed = true;
        }
      }
      if (cleanupFailed) console.error(`Recovery snapshot retained at ${recoveryFile}; run the recovery-only mode after restoring access to this staging project.`);
    }
    try {
      const revokedRoles = await revokeStagingTestAccountSessions({
        supabaseUrl: supabaseUrl.origin,
        projectRef: expectedRef,
        anonKey,
        accounts: sessionRevocationAccounts,
      });
      console.log(`PASS: globally revoked and refresh-token-verified staging test sessions for ${revokedRoles.join(', ')}.`);
    } catch {
      console.error('RECOVERY FAILURE: staging test-account global sign-out or old-refresh-token verification failed.');
      cleanupFailed = true;
    }
  }

  process.exitCode = cleanupFailed ? 1 : testExitCode;
}

main().catch((error) => {
  console.error(`Staging E2E refused: ${error instanceof Error ? error.message : 'unexpected preflight failure'}`);
  process.exitCode = 1;
});
