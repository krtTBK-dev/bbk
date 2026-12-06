export const EDITORIAL_INITIAL_FETCH_TIMEOUT_MS = 8_000;

/** Bound a group of startup requests and abort their underlying fetches together. */
export function withEditorialFetchTimeout<T>(
  request: (signal: AbortSignal) => Promise<T>,
  timeoutMs = EDITORIAL_INITIAL_FETCH_TIMEOUT_MS,
  parentSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const abortFromParent = () => controller.abort(parentSignal?.reason);
  if (parentSignal?.aborted) abortFromParent();
  else parentSignal?.addEventListener('abort', abortFromParent, { once: true });
  const timeoutError = new Error(
    `Backend editorial tidak memberi respons dalam ${Math.ceil(timeoutMs / 1_000)} saat.`,
  );

  const requestPromise = Promise.resolve()
    .then(() => request(controller.signal))
    .catch((error: unknown) => {
      if (timedOut) throw timeoutError;
      throw error;
    });

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort(timeoutError);
      reject(timeoutError);
    }, timeoutMs);
  });

  return Promise.race([requestPromise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
    parentSignal?.removeEventListener('abort', abortFromParent);
  });
}
