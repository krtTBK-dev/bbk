function matchesObjectPath(name, objectPath, prefix) {
  const relativeName = objectPath.startsWith(`${prefix}/`)
    ? objectPath.slice(prefix.length + 1)
    : objectPath;
  const basename = objectPath.slice(objectPath.lastIndexOf('/') + 1);
  return name === objectPath || name === relativeName || name === basename;
}

export function findVerifiedStorageReference(items, expectedObjectPath, prefix = 'editorial') {
  if (!Array.isArray(items) || typeof expectedObjectPath !== 'string' || !expectedObjectPath) return null;
  return items.find((item) =>
    typeof item?.id === 'string' && item.id.length > 0
    && typeof item?.name === 'string' && item.name.trim().length > 0
    && matchesObjectPath(item.name, expectedObjectPath, prefix)) ?? null;
}

export function storageListingContainsReference(items, reference) {
  return Array.isArray(items) && typeof reference?.name === 'string'
    && items.some((item) => item?.name === reference.name);
}

export function evaluateRestrictedStorageListing({ status, body }, reference) {
  if (!reference || typeof reference.id !== 'string' || typeof reference.name !== 'string') {
    return { outcome: 'inconclusive', reason: 'No verified reference object was provided.' };
  }
  if (Array.isArray(body) && body.length > 0) {
    const referenceVisible = storageListingContainsReference(body, reference);
    return {
      outcome: 'fail',
      reason: referenceVisible
        ? 'The verified reference object appeared in the restricted listing.'
        : 'The restricted listing returned object entries; names were withheld.',
    };
  }
  if (status === 401 || status === 403) {
    return { outcome: 'pass', reason: 'The listing request was denied.' };
  }
  if (!Number.isInteger(status) || status < 200 || status >= 300) {
    return { outcome: 'inconclusive', reason: 'The listing endpoint returned an unexpected HTTP status.' };
  }
  if (!Array.isArray(body)) {
    return { outcome: 'inconclusive', reason: 'The successful response was not a JSON array.' };
  }
  return { outcome: 'pass', reason: 'A verified reference exists, but the restricted listing returned no items.' };
}
