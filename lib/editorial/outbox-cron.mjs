const TARGETS = {
  staging: {
    appHost: 'bbk-editorial-staging.krtbukitkepayang.workers.dev',
    hostVariable: 'BBK_STAGING_APP_HOST',
    supabaseOrigin: 'https://xoilwpfffnhzemvftwxs.supabase.co',
  },
  production: {
    appHost: 'bbk.krtbukitkepayang.workers.dev',
    hostVariable: 'BBK_PRODUCTION_APP_HOST',
    supabaseOrigin: 'https://mplzoqudbzrevhehghbc.supabase.co',
  },
};

/** Dispatch only to the exact app/database pair declared for this environment. */
export async function dispatchEditorialOutbox(env) {
  const target = TARGETS[env.BBK_DEPLOYMENT_ENVIRONMENT];
  if (!target) {
    throw new Error('Editorial outbox scheduler refuses an unknown deployment environment.');
  }

  const appUrl = new URL(env.NEXT_PUBLIC_SITE_URL ?? '');
  const configuredHost = env[target.hostVariable];
  if (appUrl.protocol !== 'https:' || appUrl.hostname.toLowerCase() !== target.appHost
      || configuredHost?.toLowerCase() !== target.appHost) {
    throw new Error('Editorial application URL does not match the pinned environment host.');
  }

  const supabaseUrl = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? '');
  if (supabaseUrl.origin !== target.supabaseOrigin) {
    throw new Error('Editorial outbox scheduler refused a Supabase project from another environment.');
  }
  if (!env.BBK_EDITORIAL_OUTBOX_SECRET || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Editorial outbox secrets are not configured.');
  }
  if (!env.WORKER_SELF_REFERENCE || typeof env.WORKER_SELF_REFERENCE.fetch !== 'function') {
    throw new Error('Worker self-service binding is unavailable.');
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
