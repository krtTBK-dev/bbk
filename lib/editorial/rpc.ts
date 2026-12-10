export type EditorialRpcOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; status: 503 };

/** Treat both Supabase's returned error values and rejected calls as backend failures. */
export async function runEditorialRpc<T = unknown>(
  call: () => PromiseLike<unknown>,
): Promise<EditorialRpcOutcome<T>> {
  try {
    const result = await call();
    if (!result || typeof result !== 'object' || !('data' in result) || !('error' in result)) {
      return { ok: false, status: 503 };
    }
    const { data, error } = result as { data: unknown; error: unknown };
    if (error !== null && error !== undefined) return { ok: false, status: 503 };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 503 };
  }
}
