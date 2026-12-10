function listedPath(item, candidates, prefix) {
  if (typeof item?.name !== 'string' || !item.name) return null;
  const name = item.name;
  const relativePrefix = prefix.startsWith('editorial/') ? prefix.slice('editorial/'.length) : prefix;
  const candidatePath = candidates.find((candidate) => {
    const relativeToPrefix = candidate.startsWith(`${prefix}/`) ? candidate.slice(prefix.length + 1) : candidate;
    const relativeToEditorial = candidate.startsWith('editorial/') ? candidate.slice('editorial/'.length) : candidate;
    const basename = candidate.slice(candidate.lastIndexOf('/') + 1);
    return name === candidate || name === relativeToPrefix || name === relativeToEditorial || name === basename;
  });
  if (candidatePath) return candidatePath;
  if (name === prefix || name.startsWith(`${prefix}/`)) return name;
  if (name.startsWith('editorial/')) return null;
  if (name === relativePrefix || name.startsWith(`${relativePrefix}/`)) return `editorial/${name}`;
  if (name.startsWith('/') || name.split('/').some((segment) => segment === '.' || segment === '..')) return null;
  return `${prefix}/${name}`;
}

async function readPrefix(list, prefix, token) {
  try {
    const result = await list(prefix, token);
    if (!Number.isInteger(result?.status) || !result.ok || !Array.isArray(result.body)) {
      return { ok: false, status: Number.isInteger(result?.status) ? result.status : null, reason: 'verification_failed' };
    }
    return { ok: true, status: result.status, items: result.body };
  } catch {
    return { ok: false, status: null };
  }
}

export async function cleanupStoragePrefix({ prefix, candidates, token, list, remove, maxDeleteRounds = 2 }) {
  if (typeof token !== 'string' || token.length === 0) {
    return { ok: false, status: null, reason: 'verification_failed' };
  }
  let lastStatus = null;
  for (let round = 0; round < maxDeleteRounds; round += 1) {
    const listing = await readPrefix(list, prefix, token);
    lastStatus = listing.status;
    if (!listing.ok) return { ok: false, status: lastStatus, reason: listing.reason };
    if (listing.items.length === 0) return { ok: true, status: lastStatus };

    const paths = [...new Set(listing.items.map((item) => listedPath(item, candidates, prefix)))];
    if (paths.some((path) => !path)) return { ok: false, status: lastStatus, reason: 'unrecognized_listing_entry' };
    for (const path of paths) {
      try {
        await remove(path, token);
      } catch {
        // The subsequent service-role listing, not DELETE's response, decides cleanup success.
      }
    }
  }

  const finalListing = await readPrefix(list, prefix, token);
  if (!finalListing.ok) return { ok: false, status: finalListing.status, reason: finalListing.reason };
  if (finalListing.items.length > 0) return { ok: false, status: finalListing.status, reason: 'objects_remain' };
  return { ok: true, status: finalListing.status };
}
