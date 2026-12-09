const STAGING_PROJECT_REF = 'xoilwpfffnhzemvftwxs';
const PRODUCTION_PROJECT_REF = 'mplzoqudbzrevhehghbc';

/**
 * Globally revoke sessions for staging-only test identities and verify the old
 * refresh token can no longer mint a session. All network calls use plain
 * fetch so they are never attached to a Playwright browser trace.
 */
export async function revokeStagingTestAccountSessions({ supabaseUrl, projectRef, anonKey, accounts }) {
  const parsedUrl = new URL(supabaseUrl);
  if (projectRef !== STAGING_PROJECT_REF || projectRef === PRODUCTION_PROJECT_REF
      || parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== `${STAGING_PROJECT_REF}.supabase.co`
      || parsedUrl.pathname !== '/' || parsedUrl.search || parsedUrl.hash) {
    throw new Error('Session revocation refused: exact staging project guard failed.');
  }
  if (!Array.isArray(accounts) || accounts.length === 0
      || accounts.some((account) => !account?.role || !account?.email || !account?.password
        || account.email.trim().toLowerCase() === 'krtbukitkepayang@gmail.com')
      || new Set(accounts.map((account) => account.email.trim().toLowerCase())).size !== accounts.length) {
    throw new Error('Session revocation refused: staging-only test account list is invalid.');
  }

  const endpoint = parsedUrl.origin;
  const authHeaders = { apikey: anonKey, 'content-type': 'application/json' };
  const jsonResponse = async (url, options) => {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
      ...options,
    });
    return { response, body: await response.json().catch(() => null) };
  };
  const failedRoles = [];

  for (const account of accounts) {
    const role = String(account.role);
    try {
      const login = await jsonResponse(`${endpoint}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ email: account.email.trim(), password: account.password }),
      });
      const accessToken = login.body?.access_token;
      const refreshToken = login.body?.refresh_token;
      const returnedEmail = login.body?.user?.email?.toLowerCase();
      if (!login.response.ok || typeof accessToken !== 'string' || typeof refreshToken !== 'string'
          || returnedEmail !== account.email.trim().toLowerCase()) {
        failedRoles.push(role);
        continue;
      }

      const logout = await fetch(`${endpoint}/auth/v1/logout?scope=global`, {
        method: 'POST',
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
      });
      if (!logout.ok) {
        failedRoles.push(role);
        continue;
      }

      const refresh = await jsonResponse(`${endpoint}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (refresh.response.ok) {
        const accidentallyRefreshedAccessToken = refresh.body?.access_token;
        if (typeof accidentallyRefreshedAccessToken === 'string') {
          await fetch(`${endpoint}/auth/v1/logout?scope=global`, {
            method: 'POST',
            cache: 'no-store',
            signal: AbortSignal.timeout(15_000),
            headers: { apikey: anonKey, Authorization: `Bearer ${accidentallyRefreshedAccessToken}` },
          }).catch(() => null);
        }
        failedRoles.push(role);
        continue;
      }
      if (![400, 401, 403].includes(refresh.response.status)) failedRoles.push(role);
    } catch {
      failedRoles.push(role);
    }
  }

  if (failedRoles.length > 0) {
    throw new Error(`Staging session revocation or refresh-token verification failed for ${failedRoles.join(', ')}.`);
  }
  return accounts.map((account) => String(account.role));
}
