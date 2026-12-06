type SupabaseResult<T> = { data: T; error: unknown };

export type MediaReplacementOutcome<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      stage: 'original_read' | 'storage_write' | 'metadata_write';
      storageRestored: boolean | null;
      metadataRestored: boolean | null;
    };

async function completed(action: () => Promise<unknown>): Promise<boolean> {
  try {
    const result = await action();
    if (!result || typeof result !== 'object' || !('error' in result)) return false;
    return result.error === null || result.error === undefined;
  } catch {
    return false;
  }
}

/**
 * Replace a Storage object only after capturing its original bytes. If either
 * the object replacement or metadata write fails, restore both sides as far as
 * possible and expose whether each rollback was confirmed.
 */
export async function replaceEditorialMedia<T>(operations: {
  readOriginal: () => Promise<SupabaseResult<Blob | null>>;
  replaceObject: () => Promise<SupabaseResult<unknown>>;
  persistMetadata: () => Promise<SupabaseResult<T | null>>;
  restoreObject: (original: Blob) => Promise<SupabaseResult<unknown>>;
  restoreMetadata: () => Promise<SupabaseResult<unknown>>;
}): Promise<MediaReplacementOutcome<T>> {
  let original: Blob | null = null;
  try {
    const result = await operations.readOriginal();
    if (result.error || !(result.data instanceof Blob)) {
      return { ok: false, stage: 'original_read', storageRestored: null, metadataRestored: null };
    }
    original = result.data;
  } catch {
    return { ok: false, stage: 'original_read', storageRestored: null, metadataRestored: null };
  }

  let storageWriteSucceeded = false;
  try {
    const result = await operations.replaceObject();
    storageWriteSucceeded = result.error === null || result.error === undefined;
  } catch {
    storageWriteSucceeded = false;
  }
  if (!storageWriteSucceeded) {
    const storageRestored = await completed(() => operations.restoreObject(original!));
    return { ok: false, stage: 'storage_write', storageRestored, metadataRestored: true };
  }

  try {
    const result = await operations.persistMetadata();
    if ((result.error === null || result.error === undefined) && result.data != null) {
      return { ok: true, data: result.data };
    }
  } catch {
    // A thrown metadata request is treated as an unconfirmed write and rolled back.
  }

  const [storageRestored, metadataRestored] = await Promise.all([
    completed(() => operations.restoreObject(original!)),
    completed(() => operations.restoreMetadata()),
  ]);
  return { ok: false, stage: 'metadata_write', storageRestored, metadataRestored };
}
