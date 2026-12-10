const DEPLOYMENTS = {
  staging: {
    supabaseOrigin: 'https://xoilwpfffnhzemvftwxs.supabase.co',
    hostVariable: 'BBK_STAGING_APP_HOST',
  },
  production: {
    supabaseOrigin: 'https://mplzoqudbzrevhehghbc.supabase.co',
    hostVariable: 'BBK_PRODUCTION_APP_HOST',
  },
};

/** Invoke the server-only outbox endpoint through the pinned Worker self-service binding. */
export async function dispatchEditorialOutbox(env) {
  const deployment = env.BBK_DEPLOYMENT_ENVIRONMENT;
  const target = DEPLOYMENTS[deployment];
  if (!target) throw new Error('Editorial outbox scheduler is disabled for this deployment.');

  const appUrl = new URL(env.NEXT_PUBLIC_SITE_URL ?? '');
  const expectedHost = env[target.hostVariable];
  if (appUrl.protocol !== 'https:' || !expectedHost
      || appUrl.hostname.toLowerCase() !== expectedHost.toLowerCase()
      || appUrl.username || appUrl.password || appUrl.search || appUrl.hash) {
    throw new Error('Editorial application URL does not match the pinned deployment host.');
  }
  const supabaseUrl = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? '');
  if (supabaseUrl.origin !== target.supabaseOrigin) {
    throw new Error('Outbox scheduler refused a Supabase origin outside the pinned deployment project.');
  }
  if (!env.BBK_EDITORIAL_OUTBOX_SECRET || Buffer.byteLength(env.BBK_EDITORIAL_OUTBOX_SECRET) < 32
      || !env.SUPABASE_SERVICE_ROLE_KEY) {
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
