import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { decryptRecoverySnapshot, encryptRecoverySnapshot } from '../lib/editorial/staging-recovery-snapshot.mjs';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { assertEditorialAppRuntimeIdentity, assertSafeEditorialStagingTarget } from '../lib/editorial/staging-target-guard.mjs';

const productionRef = 'mplzoqudbzrevhehghbc';
const productionWorkerHost = 'bbk.krtbukitkepayang.workers.dev';
const approvalText = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';
const recoveryFile = path.join(process.cwd(), '.bbk-editorial-staging-recovery.json');

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function parseHttpsUrl(name, value) {
  let parsed;
  try { parsed = new URL(value); }
  catch { throw new Error(`${name} must be an HTTPS URL.`); }
  if (parsed.protocol !== 'https:') throw new Error(`${name} must be an HTTPS URL.`);
  return parsed;
}

function headersForService(serviceKey) {
  return { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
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

async function recoverRun({ supabaseUrl, anonKey, recoveryServiceKey, accessToken, userId, runId, runStartedAt, categorySnapshot, siteContent, userMetadata, homepageLayout }) {
  let failed = false;
  const editorHeaders = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };
  const editorJsonHeaders = { ...editorHeaders, 'content-type': 'application/json' };
  const serviceHeaders = headersForService(recoveryServiceKey);
  const fail = (message, status) => {
    failed = true;
    console.error(`RECOVERY FAILURE: ${message}${status ? ` (HTTP ${status})` : ''}.`);
  };

  // Soft-delete only this run's articles before cleaning media that may be referenced by them.
  const articleUrl = new URL('/rest/v1/editorial_articles', supabaseUrl.origin);
  articleUrl.searchParams.set('select', 'id,slug');
  articleUrl.searchParams.set('deleted_at', 'is.null');
  articleUrl.searchParams.set('slug', `like.bbk-e2e-${runId}-*`);
  let articles;
  try {
    const result = await requestJson(articleUrl, { headers: editorHeaders });
    if (!result.response.ok || !Array.isArray(result.body)) fail('could not enumerate this run\'s article records', result.response.status);
    else articles = result.body;
  } catch { fail('could not enumerate this run\'s article records'); }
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

  // Remove only assignments and calendar events created by this E2E run.
  // The editor UI has no destructive action for these operational records; cleanup
  // uses the staging-only service credential and exact unique test titles.
  async function cleanupRunRows(table, filterColumn, exactTitle, description) {
    const listUrl = new URL(`/rest/v1/${table}`, supabaseUrl.origin);
    listUrl.searchParams.set('select', 'id');
    listUrl.searchParams.set(filterColumn, `eq.${exactTitle}`);
    let rows;
    try {
      const result = await requestJson(listUrl, { headers: serviceHeaders });
      if (!result.response.ok || !Array.isArray(result.body)) {
        fail(`could not enumerate this run's ${description}`, result.response.status);
        return;
      }
      rows = result.body;
    } catch {
      fail(`could not enumerate this run's ${description}`);
      return;
    }
    for (const row of rows) {
      if (typeof row.id !== 'string') {
        fail(`refusing cleanup of a ${description} row without a valid ID`);
        continue;
      }
      const deleteUrl = new URL(`/rest/v1/${table}`, supabaseUrl.origin);
      deleteUrl.searchParams.set('id', `eq.${row.id}`);
      try {
        const response = await fetch(deleteUrl, {
          method: 'DELETE',
          headers: { ...serviceHeaders, Prefer: 'return=representation' },
          signal: AbortSignal.timeout(15_000),
        });
        const deleted = await response.json().catch(() => []);
        if (!response.ok || !Array.isArray(deleted) || deleted.length !== 1) {
          fail(`could not remove this run's ${description} row ${row.id}`, response.status);
        }
      } catch {
        fail(`could not remove this run's ${description} row ${row.id}`);
      }
    }
    try {
      const verify = await requestJson(listUrl, { headers: serviceHeaders });
      if (!verify.response.ok || !Array.isArray(verify.body) || verify.body.length !== 0) {
        fail(`read-back found remaining ${description} rows for this run`, verify.response.status);
      }
    } catch {
      fail(`could not verify removal of this run's ${description}`);
    }
  }
  await cleanupRunRows('editorial_assignments', 'payload->>title', `BBK E2E Assignment ${runId}`, 'assignment');
  await cleanupRunRows('editorial_calendar_events', 'title', `BBK E2E Event ${runId}`, 'calendar event');

  // Restore both homepage draft and published payloads, then read them back.
  if (homepageLayout && typeof homepageLayout === 'object') {
    try {
      const restoreUrl = new URL('/rest/v1/editorial_homepage_layout', supabaseUrl.origin);
      restoreUrl.searchParams.set('on_conflict', 'id');
      const restorePayload = {
        id: 'global',
        payload: homepageLayout.payload ?? { sections: [] },
        published_payload: homepageLayout.publishedPayload ?? { sections: [] },
        updated_by: homepageLayout.updatedBy ?? userId,
        updated_at: new Date().toISOString(),
      };
      const restored = await requestJson(restoreUrl, {
        method: 'POST',
        headers: { ...serviceHeaders, 'content-type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(restorePayload),
      });
      if (!restored.response.ok) {
        fail('could not restore the original homepage draft and published layout', restored.response.status);
      } else {
        const verifyUrl = new URL('/rest/v1/editorial_homepage_layout', supabaseUrl.origin);
        verifyUrl.searchParams.set('select', 'id,payload,published_payload');
        verifyUrl.searchParams.set('id', 'eq.global');
        const verification = await requestJson(verifyUrl, { headers: serviceHeaders });
        const row = Array.isArray(verification.body) ? verification.body[0] : null;
        if (!verification.response.ok || !row
            || !isDeepStrictEqual(row.payload, restorePayload.payload)
            || !isDeepStrictEqual(row.published_payload, restorePayload.published_payload)) {
          fail('homepage draft and published layout failed recovery verification', verification.response.status);
        }
      }
    } catch {
      fail('could not restore and verify the original homepage layout');
    }
  }

  // Remove only the public complaint created by this run, including its
  // communications first because the foreign key intentionally restricts parent deletion.
  const inboxSubject = `[Aduan kejiranan] BBK E2E Inbox ${runId}`;
  const complaintUrl = new URL('/rest/v1/editorial_complaints', supabaseUrl.origin);
  complaintUrl.searchParams.set('select', 'id,subject,created_at');
  complaintUrl.searchParams.set('subject', `eq.${inboxSubject}`);
  complaintUrl.searchParams.set('created_at', `gte.${runStartedAt}`);
  let complaintRows;
  try {
    const result = await requestJson(complaintUrl, { headers: serviceHeaders });
    if (!result.response.ok || !Array.isArray(result.body)) fail('could not enumerate this run\'s Inbox complaint', result.response.status);
    else complaintRows = result.body;
  } catch {
    fail('could not enumerate this run\'s Inbox complaint');
  }
  for (const complaint of complaintRows ?? []) {
    if (typeof complaint.id !== 'string') {
      fail('refusing Inbox cleanup for a complaint without a valid ID');
      continue;
    }
    if (typeof complaint.created_at !== 'string' || Date.parse(complaint.created_at) < Date.parse(runStartedAt)) {
      fail(`refusing Inbox cleanup for complaint ${complaint.id} created before this run`);
      continue;
    }

    // Outbox and communications have RESTRICT foreign keys to the complaint.
    // Delete only their rows attached to this exact run-tagged complaint first.
    const outboxUrl = new URL('/rest/v1/editorial_complaint_notification_outbox', supabaseUrl.origin);
    outboxUrl.searchParams.set('select', 'id,created_at');
    outboxUrl.searchParams.set('complaint_id', `eq.${complaint.id}`);
    try {
      const outboxResult = await requestJson(outboxUrl, { headers: serviceHeaders });
      if (!outboxResult.response.ok || !Array.isArray(outboxResult.body)) {
        fail(`could not enumerate Inbox outbox rows for complaint ${complaint.id}`, outboxResult.response.status);
        continue;
      }
      for (const outbox of outboxResult.body) {
        if (typeof outbox.id !== 'number' || typeof outbox.created_at !== 'string'
            || Date.parse(outbox.created_at) < Date.parse(runStartedAt)) {
          fail(`refusing to remove an Inbox outbox row outside this run for complaint ${complaint.id}`);
          continue;
        }
        const deleteOutboxUrl = new URL('/rest/v1/editorial_complaint_notification_outbox', supabaseUrl.origin);
        deleteOutboxUrl.searchParams.set('id', `eq.${outbox.id}`);
        const deletedOutbox = await requestJson(deleteOutboxUrl, {
          method: 'DELETE',
          headers: { ...serviceHeaders, Prefer: 'return=representation' },
        });
        if (!deletedOutbox.response.ok || !Array.isArray(deletedOutbox.body) || deletedOutbox.body.length !== 1) {
          fail(`could not remove Inbox notification outbox row ${outbox.id}`, deletedOutbox.response.status);
        }
      }
      const verifyOutbox = await requestJson(outboxUrl, { headers: serviceHeaders });
      if (!verifyOutbox.response.ok || !Array.isArray(verifyOutbox.body) || verifyOutbox.body.length !== 0) {
        fail(`Inbox notification outbox rows remain for complaint ${complaint.id}`, verifyOutbox.response.status);
        continue;
      }
    } catch {
      fail(`could not clean Inbox notification outbox rows for complaint ${complaint.id}`);
      continue;
    }

    const communicationUrl = new URL('/rest/v1/editorial_complaint_communications', supabaseUrl.origin);
    communicationUrl.searchParams.set('select', 'id,created_at');
    communicationUrl.searchParams.set('complaint_id', `eq.${complaint.id}`);
    try {
      const communicationResult = await requestJson(communicationUrl, { headers: serviceHeaders });
      if (!communicationResult.response.ok || !Array.isArray(communicationResult.body)) {
        fail(`could not enumerate Inbox communications for complaint ${complaint.id}`, communicationResult.response.status);
        continue;
      }
      for (const communication of communicationResult.body) {
        if (typeof communication.id !== 'string' || typeof communication.created_at !== 'string'
            || Date.parse(communication.created_at) < Date.parse(runStartedAt)) {
          fail(`refusing to remove an Inbox communication outside this run for complaint ${complaint.id}`);
          continue;
        }
        const deleteCommunicationUrl = new URL('/rest/v1/editorial_complaint_communications', supabaseUrl.origin);
        deleteCommunicationUrl.searchParams.set('id', `eq.${communication.id}`);
        const deleted = await requestJson(deleteCommunicationUrl, {
          method: 'DELETE',
          headers: { ...serviceHeaders, Prefer: 'return=representation' },
        });
        if (!deleted.response.ok || !Array.isArray(deleted.body) || deleted.body.length !== 1) {
          fail(`could not remove Inbox communication ${communication.id}`, deleted.response.status);
        }
      }
      const verifyCommunications = await requestJson(communicationUrl, { headers: serviceHeaders });
      if (!verifyCommunications.response.ok || !Array.isArray(verifyCommunications.body) || verifyCommunications.body.length !== 0) {
        fail(`Inbox communications remain for complaint ${complaint.id}`, verifyCommunications.response.status);
        continue;
      }
      const deleteComplaintUrl = new URL('/rest/v1/editorial_complaints', supabaseUrl.origin);
      deleteComplaintUrl.searchParams.set('id', `eq.${complaint.id}`);
      const deletedComplaint = await requestJson(deleteComplaintUrl, {
        method: 'DELETE',
        headers: { ...serviceHeaders, Prefer: 'return=representation' },
      });
      if (!deletedComplaint.response.ok || !Array.isArray(deletedComplaint.body) || deletedComplaint.body.length !== 1) {
        fail(`could not remove this run's Inbox complaint ${complaint.id}`, deletedComplaint.response.status);
      }
    } catch {
      fail(`could not remove this run's Inbox complaint ${complaint.id}`);
    }
  }
  try {
    const verify = await requestJson(complaintUrl, { headers: serviceHeaders });
    if (!verify.response.ok || !Array.isArray(verify.body) || verify.body.length !== 0) {
      fail('read-back found a remaining Inbox complaint for this run', verify.response.status);
    }
  } catch {
    fail('could not verify Inbox complaint cleanup');
  }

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

  // Restore profile metadata with the staging-only Auth Admin credential.
  // This runs in the parent Node process, never inside Playwright or a browser trace.
  try {
    const adminUserUrl = `${supabaseUrl.origin}/auth/v1/admin/users/${encodeURIComponent(userId)}`;
    const adminHeaders = { ...headersForService(recoveryServiceKey), 'content-type': 'application/json' };
    const restoredProfile = await requestJson(adminUserUrl, {
      method: 'PUT', headers: adminHeaders, body: JSON.stringify({ user_metadata: userMetadata }),
    });
    const restoredUser = restoredProfile.body?.user ?? restoredProfile.body;
    if (!restoredProfile.response.ok || restoredUser?.id !== userId
        || !isDeepStrictEqual(restoredUser?.user_metadata, userMetadata)) {
      fail('could not restore Chief Editor profile metadata with the staging Auth Admin API', restoredProfile.response.status);
    } else {
      const verification = await requestJson(adminUserUrl, { headers: headersForService(recoveryServiceKey) });
      const verifiedUser = verification.body?.user ?? verification.body;
      if (!verification.response.ok || verifiedUser?.id !== userId
          || !isDeepStrictEqual(verifiedUser?.user_metadata, userMetadata)) {
        fail('staging Auth Admin read-back did not confirm restored Chief Editor profile metadata', verification.response.status);
      }
    }
  } catch { fail('could not restore and verify Chief Editor profile metadata with the staging Auth Admin API'); }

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

  if (!failed) console.log(`Recovery check passed for test run ${runId}: articles, assignments, calendar events, Inbox outbox, communications and complaint, category, media, homepage layout, profile and portal state handled.`);
  return !failed;
}

async function resetDedicatedStagingE2eMfa(supabaseUrl, serviceRoleKey, userId) {
  const admin = createClient(supabaseUrl.origin, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const listed = await admin.auth.admin.mfa.listFactors({ userId });
  if (listed.error) throw new Error('Could not inspect the staging E2E identity MFA factors; no factor was changed.');

  const factors = listed.data?.factors ?? [];
  const unexpectedVerified = factors.filter((factor) =>
    factor.status === 'verified' && factor.friendly_name !== 'BBK Newsroom',
  );
  if (unexpectedVerified.length > 0) {
    throw new Error('The staging E2E identity has a verified MFA factor outside the BBK Newsroom test factor; refusing to remove or bypass it.');
  }

  for (const factor of factors.filter((item) => item.friendly_name === 'BBK Newsroom')) {
    const removed = await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
    if (removed.error) throw new Error('Could not reset the previous BBK Newsroom staging test factor; refusing to continue.');
  }
  console.log('PASS: previous BBK Newsroom test MFA factor reset for the dedicated staging identity.');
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
  const anonKey = required('BBK_E2E_SUPABASE_ANON_KEY');
  const recoveryServiceKey = required('BBK_E2E_STAGING_RECOVERY_SERVICE_ROLE_KEY');
  const email = required('BBK_E2E_EDITOR_EMAIL');
  const password = required('BBK_E2E_EDITOR_PASSWORD');
  const projectRef = assertSafeEditorialStagingTarget({
    appUrl, supabaseUrl, expectedProjectRef: expectedRef, stagingAppHost,
    productionAppHosts, productionProjectRef: productionRef, productionWorkerHost,
  });
  if (email.trim().toLowerCase() === 'krtbukitkepayang@gmail.com') {
    throw new Error('Production Chief identity is forbidden in staging E2E; provide a confirmed staging-only Chief test account.');
  }

  const recoveryOnly = process.env.BBK_E2E_STAGING_RECOVER_ONLY === '1';
  let pendingRecovery = null;
  if (existsSync(recoveryFile)) {
    if (!recoveryOnly) throw new Error('A prior run left a recovery snapshot. Run with BBK_E2E_STAGING_RECOVER_ONLY=1 before starting another test.');
    try { pendingRecovery = decryptRecoverySnapshot(readFileSync(recoveryFile, 'utf8'), recoveryServiceKey); }
    catch { throw new Error('The encrypted recovery snapshot could not be authenticated; no database request was sent.'); }
    if (pendingRecovery?.projectRef !== expectedRef || !/^bbk-e2e-[a-f0-9]{12}$/.test(pendingRecovery?.runId ?? '')
        || !pendingRecovery?.siteContent || typeof pendingRecovery.siteContent !== 'object'
        || !pendingRecovery?.userMetadata || typeof pendingRecovery.userMetadata !== 'object'
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pendingRecovery?.userId ?? '')
        || !pendingRecovery?.category || typeof pendingRecovery.category !== 'object'
        || typeof pendingRecovery?.startedAt !== 'string' || !Number.isFinite(Date.parse(pendingRecovery.startedAt))) {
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
    });
  }

  let accessToken;
  let authenticatedUserId = '';
  let originalSiteContent;
  let originalUserMetadata;
  let originalHomepageLayout;
  let categorySnapshot;
  const runId = recoveryOnly ? pendingRecovery.runId : `bbk-e2e-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const runStartedAt = recoveryOnly ? pendingRecovery.startedAt : new Date().toISOString();
  const totpSecretFile = path.join(process.env.RUNNER_TEMP || path.dirname(recoveryFile), `bbk-staging-totp-${runId}.secret`);
  let testExitCode = 1;
  let cleanupFailed = false;

  try {
    const authResult = await requestJson(`${supabaseUrl.origin}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!authResult.response.ok || !authResult.body?.access_token
        || authResult.body.user?.email?.toLowerCase() !== email.toLowerCase()
        || !authResult.body.user?.email_confirmed_at) {
      throw new Error('The selected non-production project did not confirm the Chief Editor identity.');
    }
    accessToken = authResult.body.access_token;
    authenticatedUserId = authResult.body.user.id;
    if (recoveryOnly && authenticatedUserId !== pendingRecovery.userId) {
      throw new Error('The recovery snapshot belongs to a different staging identity; no recovery request was sent.');
    }
    originalUserMetadata = recoveryOnly ? pendingRecovery.userMetadata : authResult.body.user.user_metadata ?? {};
    let headers = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };

    const roleResult = await requestJson(`${supabaseUrl.origin}/rest/v1/editorial_roles?select=role&user_id=eq.${encodeURIComponent(authResult.body.user.id)}`, { headers });
    if (!roleResult.response.ok || !Array.isArray(roleResult.body) || !roleResult.body.some((row) => row.role === 'chief_editor')) {
      throw new Error('The authenticated E2E identity is not a Chief Editor in the selected non-production project.');
    }

    if (!recoveryOnly) {
      await resetDedicatedStagingE2eMfa(supabaseUrl, recoveryServiceKey, authenticatedUserId);
      // Removing a verified factor invalidates its prior sessions. Obtain a fresh AAL1
      // test session after the guarded reset; never reuse the pre-reset access token.
      const refreshedAuth = await requestJson(`${supabaseUrl.origin}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: anonKey, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!refreshedAuth.response.ok || !refreshedAuth.body?.access_token
          || refreshedAuth.body.user?.id !== authenticatedUserId
          || refreshedAuth.body.user?.email?.toLowerCase() !== email.toLowerCase()
          || !refreshedAuth.body.user?.email_confirmed_at) {
        throw new Error('Could not refresh the dedicated staging Chief session after resetting its prior test MFA factor.');
      }
      accessToken = refreshedAuth.body.access_token;
      headers = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };
    }
    // Verify the recovery credential against the exact service_role-only cleanup RPC.
    // Its invalid-run-id guard raises SQLSTATE 22023 before any DELETE can execute.
    // Do not probe editorial_media directly: service_role bypasses RLS, but still needs
    // explicit table grants, and this workflow intentionally does not grant it table SELECT.
    const recoveryProbe = await requestJson(`${supabaseUrl.origin}/rest/v1/rpc/cleanup_editorial_staging_test_media`, {
      method: 'POST',
      headers: { ...headersForService(recoveryServiceKey), 'content-type': 'application/json' },
      body: JSON.stringify({ p_run_id: 'bbk-e2e-preflight-invalid' }),
    });
    if (recoveryProbe.response.status !== 400
        || recoveryProbe.body?.code !== '22023'
        || recoveryProbe.body?.message !== 'Staging E2E run id is invalid') {
      throw new Error('The staging-only recovery credential could not reach the guarded cleanup RPC; no E2E writes were started.');
    }

    if (recoveryOnly) {
      originalSiteContent = pendingRecovery.siteContent;
      originalHomepageLayout = pendingRecovery.homepageLayout ?? null;
      categorySnapshot = pendingRecovery.category;
      console.log('Running recovery-only mode from the saved pre-test snapshot.');
    } else {
      const [contentResult, categoryResult, homepageResult] = await Promise.all([
        requestJson(`${supabaseUrl.origin}/rest/v1/editorial_site_content?select=payload&id=eq.global`, { headers }),
        requestJson(`${supabaseUrl.origin}/rest/v1/editorial_categories?select=id,name,slug,bureau_id,description,active,sort_order&order=sort_order.asc&limit=1`, { headers }),
        requestJson(`${supabaseUrl.origin}/rest/v1/editorial_homepage_layout?select=payload,published_payload,updated_by&id=eq.global`, { headers }),
      ]);
      if (!contentResult.response.ok || !Array.isArray(contentResult.body) || contentResult.body.length !== 1 || !contentResult.body[0]?.payload) {
        throw new Error('Could not capture the original portal content; E2E writes were not started.');
      }
      if (!categoryResult.response.ok || !Array.isArray(categoryResult.body) || !categoryResult.body[0]) {
        throw new Error('Could not capture a category to edit and restore; E2E writes were not started.');
      }
      if (!homepageResult.response.ok || !Array.isArray(homepageResult.body) || homepageResult.body.length > 1) {
        throw new Error('Could not capture the original homepage layout; E2E writes were not started.');
      }
      originalSiteContent = contentResult.body[0].payload;
      const homepageRow = homepageResult.body[0] ?? {};
      originalHomepageLayout = {
        payload: homepageRow.payload ?? { sections: [] },
        publishedPayload: homepageRow.published_payload ?? { sections: [] },
        updatedBy: homepageRow.updated_by ?? authResult.body.user.id,
      };
      const categoryRow = categoryResult.body[0];
      categorySnapshot = {
        id: categoryRow.id, name: categoryRow.name, slug: categoryRow.slug, description: categoryRow.description ?? '',
        ...(categoryRow.bureau_id ? { bureauId: categoryRow.bureau_id } : {}),
        active: categoryRow.active === true, sortOrder: Number(categoryRow.sort_order ?? 0),
      };
      originalUserMetadata = authResult.body.user.user_metadata ?? {};
      const recoverySnapshot = {
        projectRef: expectedRef, runId, userId: authenticatedUserId,
        siteContent: originalSiteContent, userMetadata: originalUserMetadata, category: categorySnapshot, homepageLayout: originalHomepageLayout, startedAt: runStartedAt,
      };
      writeFileSync(recoveryFile, encryptRecoverySnapshot(recoverySnapshot, recoveryServiceKey), {
        encoding: 'utf8', mode: 0o600, flag: 'wx',
      });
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
        BBK_E2E_RUN_ID: runId,
        BBK_E2E_CATEGORY_SNAPSHOT: JSON.stringify(categorySnapshot),
        BBK_E2E_TOTP_SECRET_FILE: totpSecretFile,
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
      cleanupFailed = !await recoverRun({ supabaseUrl, anonKey, recoveryServiceKey, accessToken, userId: authenticatedUserId, runId, runStartedAt, categorySnapshot, siteContent: originalSiteContent, userMetadata: originalUserMetadata, homepageLayout: originalHomepageLayout });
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
      if (existsSync(totpSecretFile)) unlinkSync(totpSecretFile);
    } catch {
      console.error('SECURITY CLEANUP FAILURE: the temporary staging TOTP file could not be removed.');
      cleanupFailed = true;
    }
  }

  process.exitCode = cleanupFailed ? 1 : testExitCode;
}

main().catch((error) => {
  console.error(`Staging E2E refused: ${error instanceof Error ? error.message : 'unexpected preflight failure'}`);
  process.exitCode = 1;
});
