const API = 'https://api.pwnedpasswords.com/range/';

function toHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/**
 * Uses Have I Been Pwned's k-anonymity range API. Only the first five SHA-1
 * characters leave this runtime; the full password and full hash never do.
 * Callers must fail closed when the service is unavailable.
 */
export async function isPwnedPassword(
  password: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!password) throw new Error('Password is required for the compromise check.');
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password));
  const hash = toHex(digest);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);

  const response = await fetcher(`${API}${prefix}`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      'Add-Padding': 'true',
      'User-Agent': 'BBK-Newsroom-Password-Safety',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Password compromise service returned HTTP ${response.status}.`);

  const lines = (await response.text()).split(/\r?\n/);
  for (const line of lines) {
    const separator = line.indexOf(':');
    if (separator <= 0) continue;
    if (line.slice(0, separator).trim().toUpperCase() === suffix) {
      const count = Number(line.slice(separator + 1).trim());
      return Number.isFinite(count) && count > 0;
    }
  }
  return false;
}
