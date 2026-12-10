import { createClient } from '@supabase/supabase-js';

function createAdminFetch(serviceKey: string): typeof fetch {
  return (input, init) => {
    if (!serviceKey.startsWith('sb_secret_')) return globalThis.fetch(input, init);

    // supabase-js 2.120.0 uses the API key as a REST Bearer fallback when no
    // session exists. New-format secret keys belong only in `apikey`; remove
    // only that exact fallback, leaving user JWTs and any other Bearer intact.
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    if (init?.headers) {
      new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    }
    if (headers.get('Authorization') === `Bearer ${serviceKey}`) {
      headers.delete('Authorization');
    }
    return globalThis.fetch(input, { ...init, headers });
  };
}

/** Server-only Supabase Admin client. Never import from a client component or expose the key. */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error('Server Supabase Admin configuration is missing.');
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: createAdminFetch(serviceKey) },
  });
}
