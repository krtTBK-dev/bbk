import { createClient } from '@supabase/supabase-js';

/** Server-only Supabase Admin client. Never import from a client component or expose the key. */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error('Server Supabase Admin configuration is missing.');
  return createClient(url, serviceKey, {
    global: {
      // Auth admin reads are used as canonical read-after-write verification.
      // Bypass Next.js/OpenNext fetch caching so a prior profile GET cannot
      // satisfy the verification with a stale user_metadata snapshot.
      fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
    },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
