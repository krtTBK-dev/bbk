import { spawn } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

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

async function requestJson(url, options = {}) {
  let response;
  try { response = await fetch(url, { cache: 'no-store', ...options }); }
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

async function main() {
  if (process.env.BBK_E2E_STAGING_MUTATION_APPROVAL !== approvalText) {
    throw new Error('Explicit non-production test-data approval is required; no request was sent.');
  }
  const appUrl = parseHttpsUrl('BBK_E2E_APP_URL', required('BBK_E2E_APP_URL'));
  const supabaseUrl = parseHttpsUrl('BBK_E2E_SUPABASE_URL', required('BBK_E2E_SUPABASE_URL'));
  const expectedRef = required('BBK_E2E_PROJECT_REF');
  const anonKey = required('BBK_E2E_SUPABASE_ANON_KEY');
  const email = required('BBK_E2E_EDITOR_EMAIL');
  const password = required('BBK_E2E_EDITOR_PASSWORD');
  const projectRef = supabaseUrl.hostname.split('.')[0];

  if (expectedRef === productionRef || projectRef === productionRef) {
    throw new Error('Refusing E2E: the selected Supabase project is production. No request was sent.');
  }
  if (projectRef !== expectedRef) throw new Error('Supabase URL does not match the explicitly expected non-production project ref.');
  if (appUrl.hostname === productionWorkerHost || appUrl.hostname === 'bbk.krtbukitkepayang.workers.dev') {
    throw new Error('Refusing E2E: the selected application host is production. No request was sent.');
  }
  if (email.toLowerCase() !== 'krtbukitkepayang@gmail.com') {
    throw new Error('The E2E identity must be the confirmed Chief Editor account.');
  }

  const recoveryOnly = process.env.BBK_E2E_STAGING_RECOVER_ONLY === '1';
  let pendingRecovery = null;
  if (existsSync(recoveryFile)) {
    if (!recoveryOnly) throw new Error('A prior run left a recovery snapshot. Run with BBK_E2E_STAGING_RECOVER_ONLY=1 before starting another test.');
    try { pendingRecovery = JSON.parse(readFileSync(recoveryFile, 'utf8')); }
    catch { throw new Error('The saved recovery snapshot is unreadable; no database request was sent.'); }
    if (pendingRecovery?.projectRef !== expectedRef || !pendingRecovery?.siteContent || typeof pendingRecovery.siteContent !== 'object') {
      throw new Error('The recovery snapshot does not match the selected non-production project; no request was sent.');
    }
  } else if (recoveryOnly) {
    throw new Error('No pending recovery snapshot exists; no database request was sent.');
  }

  let accessToken;
  let originalSiteContent;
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
    const headers = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };

    const roleResult = await requestJson(`${supabaseUrl.origin}/rest/v1/editorial_roles?select=role&user_id=eq.${encodeURIComponent(authResult.body.user.id)}`, { headers });
    if (!roleResult.response.ok || !Array.isArray(roleResult.body) || !roleResult.body.some((row) => row.role === 'chief_editor')) {
      throw new Error('The authenticated E2E identity is not a Chief Editor in the selected non-production project.');
    }

    if (recoveryOnly) {
      originalSiteContent = pendingRecovery.siteContent;
      console.log('Running recovery-only mode from the saved pre-test portal snapshot.');
    } else {
      const contentResult = await requestJson(`${supabaseUrl.origin}/rest/v1/editorial_site_content?select=payload&id=eq.global`, { headers });
      if (!contentResult.response.ok || !Array.isArray(contentResult.body) || contentResult.body.length !== 1 || !contentResult.body[0]?.payload) {
        throw new Error('Could not capture the original portal content; E2E writes were not started.');
      }
      originalSiteContent = contentResult.body[0].payload;
      writeFileSync(recoveryFile, JSON.stringify({ projectRef: expectedRef, siteContent: originalSiteContent }), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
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
    };
      console.log('Running editorial UI acceptance against the explicitly selected non-production application and Supabase project.');
      testExitCode = await runPlaywright(childEnv);
    }
  } catch (error) {
    console.error(`Staging E2E preflight/test failed: ${error instanceof Error ? error.message : 'unexpected error'}`);
    testExitCode = 1;
  } finally {
    if (originalSiteContent && accessToken) {
      const headers = { apikey: anonKey, Authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' };
      const restored = await requestJson(`${supabaseUrl.origin}/rest/v1/rpc/save_editorial_site_content`, {
        method: 'POST', headers, body: JSON.stringify({ p_payload: originalSiteContent }),
      }).catch(() => null);
      if (!restored?.response.ok) {
        console.error(`RECOVERY FAILURE: original portal content restore failed (${restored?.response.status ?? 'request failed'}).`);
        cleanupFailed = true;
      } else {
        const verification = await requestJson(`${supabaseUrl.origin}/rest/v1/editorial_site_content?select=payload&id=eq.global`, {
          headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
        }).catch(() => null);
        const rows = verification?.body;
        if (!verification?.response.ok || !Array.isArray(rows) || rows.length !== 1
            || !isDeepStrictEqual(rows[0]?.payload, originalSiteContent)) {
          console.error(`RECOVERY FAILURE: restored portal content did not match the pre-test snapshot (${verification?.response.status ?? 'verification failed'}).`);
          cleanupFailed = true;
        } else {
          try {
            unlinkSync(recoveryFile);
            console.log('Recovery check passed: portal settings and announcements match the pre-test snapshot.');
          } catch {
            console.error('RECOVERY WARNING: database content was restored, but the local recovery snapshot could not be removed.');
            cleanupFailed = true;
          }
        }
      }
    }
  }

  process.exitCode = cleanupFailed ? 1 : testExitCode;
}

main().catch((error) => {
  console.error(`Staging E2E refused: ${error instanceof Error ? error.message : 'unexpected preflight failure'}`);
  process.exitCode = 1;
});
