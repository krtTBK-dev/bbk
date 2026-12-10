const STAGING_PROJECT_URL = 'https://xoilwpfffnhzemvftwxs.supabase.co';

/** Invoke the server-only outbox endpoint through the Worker self-service binding. */
export async function dispatchEditorialOutbox(env) {
  if (env.BBK_DEPLOYMENT_ENVIRONMENT !== 'staging') {
    throw new Error('Staging-only outbox scheduler is disabled for this deployment.');
  }
  const appUrl = new URL(env.NEXT_PUBLIC_SITE_URL ?? '');
  if (appUrl.protocol !== 'https:' || !env.BBK_STAGING_APP_HOST
      || appUrl.hostname.toLowerCase() !== env.BBK_STAGING_APP_HOST.toLowerCase()) {
    throw new Error('Staging application URL does not match the pinned staging host.');
  }
  const supabaseUrl = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? '');
  if (supabaseUrl.origin !== STAGING_PROJECT_URL) {
    throw new Error('Outbox scheduler refused a non-staging Supabase origin.');
  }
  if (!env.BBK_EDITORIAL_OUTBOX_SECRET || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Staging outbox secrets are not configured.');
  }
  if (!env.WORKER_SELF_REFERENCE || typeof env.WORKER_SELF_REFERENCE.fetch !== 'function') {
    throw new Error('Staging Worker self-service binding is unavailable.');
  }

  const endpoint = new URL('/api/internal/editorial-outbox', appUrl);
  const response = await env.WORKER_SELF_REFERENCE.fetch(new Request(endpoint, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.BBK_EDITORIAL_OUTBOX_SECRET}` },
  }));
  if (!response.ok) throw new Error(`Editorial outbox endpoint returned HTTP ${response.status}.`);
  const result = await response.json();
  const counts = ['claimed', 'reclaimed', 'completed', 'failed'];
  if (!result || counts.some((key) => !Number.isInteger(result[key]) || result[key] < 0)) {
    throw new Error('Editorial outbox endpoint returned an invalid status summary.');
  }
  return Object.fromEntries(counts.map((key) => [key, result[key]]));
}
