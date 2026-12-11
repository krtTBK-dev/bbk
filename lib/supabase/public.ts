import { createClient } from '@supabase/supabase-js';

/**
 * Public-reader client that deliberately does not inherit browser/session cookies.
 * Public API routes must continue using the anon role even when a signed-in editor
 * or journalist requests the page; private editor data uses the authenticated client.
 */
export function createSupabasePublicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Supabase public reader is not configured.');
  }
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
