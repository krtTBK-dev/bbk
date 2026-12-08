export const STAGING_PROJECT_REF = 'xoilwpfffnhzemvftwxs';
export const STAGING_WORKER_NAME = 'bbk-editorial-staging';
export const PRODUCTION_PROJECT_REF = 'mplzoqudbzrevhehghbc';
export const PRODUCTION_WORKER_NAME = 'bbk';
export const OFFICIAL_GMAIL_ACCOUNT = 'krtbukitkepayang@gmail.com';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1', '0.0.0.0']);
const STAGING_CALLBACK_PATHS = new Set(['/auth/callback', '/auth/callback?next=/reset-password']);
const PRODUCTION_WORKER_HOST = 'bbk.krtbukitkepayang.workers.dev';

function cleanHttpsUrl(value, label) {
  let url;
  try { url = new URL(value); }
  catch { throw new Error(`${label} is missing or is not a valid URL.`); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error(`${label} must be a clean HTTPS URL.`);
  }
  return url;
}

function normalizeList(value, label) {
  const list = Array.isArray(value) ? value.map(String)
    : typeof value === 'string' ? value.split(/[\n,]/) : null;
  if (!list) throw new Error(`${label} is missing.`);
  return list.map((item) => item.trim()).filter(Boolean);
}

function exactStagingRedirect(entry, appUrl) {
  if (entry.includes('*')) return false;
  let url;
  try { url = new URL(entry); }
  catch { return false; }
  if (url.protocol !== 'https:' || url.origin !== appUrl.origin || url.pathname !== '/auth/callback'
      || url.username || url.password || url.hash) return false;
  return STAGING_CALLBACK_PATHS.has(`${url.pathname}${url.search}`);
}

function cleanGmailAppsScriptUrl(value) {
  const url = cleanHttpsUrl(value, 'Google Apps Script web app URL');
  if (url.hostname !== 'script.google.com' || !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname) || url.search) {
    throw new Error('Google Apps Script URL must be the exact deployed /macros/s/<deployment>/exec endpoint.');
  }
  return url;
}

export function assertStagingExecutionGate(input) {
  const mode = input.mode ?? 'predeploy';
  if (mode !== 'predeploy' && mode !== 'postdeploy') throw new Error('Unknown staging execution gate mode.');
  const appUrl = cleanHttpsUrl(input.appUrl, 'Staging application URL');
  const supabaseUrl = cleanHttpsUrl(input.supabaseUrl, 'Staging Supabase URL');
  const host = appUrl.hostname.toLowerCase();
  if (LOOPBACK.has(host) || LOOPBACK.has(supabaseUrl.hostname.toLowerCase())) {
    throw new Error('Loopback/localhost targets are never allowed for staging execution.');
  }
  if (appUrl.pathname !== '/' || appUrl.search || appUrl.port || host !== input.stagingAppHost?.trim().toLowerCase()) {
    throw new Error('Staging application URL does not match its exact approved host.');
  }
  if (supabaseUrl.hostname.toLowerCase() !== `${STAGING_PROJECT_REF}.supabase.co`
      || input.projectRef !== STAGING_PROJECT_REF || input.projectRef === PRODUCTION_PROJECT_REF) {
    throw new Error('Supabase target is not the exact approved staging project ref.');
  }

  const productionHosts = normalizeList(input.productionAppHosts, 'Production hostname denylist')
    .map((item) => item.toLowerCase());
  if (!productionHosts.includes(PRODUCTION_WORKER_HOST) || productionHosts.includes(host)) {
    throw new Error('Production hostname denylist is missing a known production host or contains the staging target.');
  }
  if (input.workerEnvironment !== 'staging' || input.expectedWorkerName !== STAGING_WORKER_NAME
      || input.actualWorkerName !== STAGING_WORKER_NAME || input.actualWorkerName === PRODUCTION_WORKER_NAME) {
    throw new Error('Configured deployment target is not the dedicated staging Worker.');
  }

  const auth = input.authConfig;
  const authSiteUrl = cleanHttpsUrl(auth?.site_url ?? '', 'Supabase Auth Site URL');
  if (authSiteUrl.origin !== appUrl.origin) throw new Error('Supabase Auth Site URL does not match the staging app origin.');
  const authRedirect = cleanHttpsUrl(input.authRedirectUri, 'Staging Auth redirect URI');
  if (authRedirect.origin !== appUrl.origin || authRedirect.pathname !== '/auth/callback' || authRedirect.search) {
    throw new Error('Auth callback URI must point exactly to the staging app callback.');
  }
  const redirects = normalizeList(auth.uri_allow_list ?? auth.allowed_redirect_urls, 'Supabase Auth redirect allowlist');
  if (redirects.length !== 2 || redirects.some((entry) => !exactStagingRedirect(entry, appUrl))
      || !STAGING_CALLBACK_PATHS.has(new URL(redirects[0]).pathname + new URL(redirects[0]).search)
      || !redirects.some((entry) => entry === new URL('/auth/callback', appUrl).toString())
      || !redirects.some((entry) => entry === new URL('/auth/callback?next=/reset-password', appUrl).toString())) {
    throw new Error('Supabase Auth redirect allowlist must contain only the two exact staging callbacks.');
  }

  const productionEmailDomains = normalizeList(input.productionEmailDomains, 'Production email domain denylist')
    .map((domain) => domain.toLowerCase());
  if (!productionEmailDomains.includes('gmail.com')) {
    throw new Error('Production email domain denylist must continue to include gmail.com.');
  }
  const gmailUrl = cleanGmailAppsScriptUrl(input.gmailAppsScriptUrl);
  const smoke = input.gmailSmokeTest;
  if (input.emailProvider?.toLowerCase() !== 'apps_script_gmail'
      || input.gmailAccount?.trim().toLowerCase() !== OFFICIAL_GMAIL_ACCOUNT) {
    throw new Error('Staging must use the approved Gmail Apps Script account.');
  }
  if (mode === 'predeploy' && (smoke?.ok !== true || smoke.account?.toLowerCase() !== OFFICIAL_GMAIL_ACCOUNT
      || smoke.recipient?.toLowerCase() !== OFFICIAL_GMAIL_ACCOUNT
      || typeof smoke.messageId !== 'string' || !smoke.messageId
      || typeof smoke.testId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(smoke.testId))) {
    throw new Error('Gmail Apps Script smoke delivery was not confirmed by the approved KRT account.');
  }

  if (mode === 'postdeploy') {
    const identity = input.runtimeIdentity;
    const deployedWorkerNames = input.actualWorkerNames ?? [];
    if (identity?.deploymentEnvironment !== 'staging' || identity?.projectRef !== STAGING_PROJECT_REF
        || identity?.canonicalHost !== appUrl.host.toLowerCase() || identity?.requestHost !== appUrl.host.toLowerCase()
        || identity?.workerTargetName !== STAGING_WORKER_NAME
        || identity?.emailProvider?.toLowerCase() !== 'apps_script_gmail' || identity?.emailFrom !== OFFICIAL_GMAIL_ACCOUNT
        || deployedWorkerNames.filter((name) => name === STAGING_WORKER_NAME).length !== 1
        || deployedWorkerNames.includes(PRODUCTION_WORKER_NAME)) {
      throw new Error('Live application identity does not match the staging project, host, Gmail sender and Worker target.');
    }
  }

  return Object.freeze({
    mode,
    projectRef: STAGING_PROJECT_REF,
    appOrigin: appUrl.origin,
    authRedirectUri: authRedirect.toString(),
    workerName: STAGING_WORKER_NAME,
    emailProvider: 'apps_script_gmail',
    sender: OFFICIAL_GMAIL_ACCOUNT,
    gmailAppsScriptUrl: gmailUrl.toString(),
    gmailTestId: smoke.testId,
    gmailMessageId: smoke.messageId,
  });
}
