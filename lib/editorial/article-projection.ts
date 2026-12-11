type EditorialArticleRow = {
  id: string;
  slug: string;
  status?: string | null;
  published_at?: string | null;
  payload: Record<string, unknown>;
};

/**
 * Convert a persisted Postgres article row to the application Article shape.
 * An unpublished row has published_at = NULL; that optional TypeScript field
 * must be omitted from JSON rather than emitted as null.
 */
export function toEditorialArticlePayload(row: EditorialArticleRow): Record<string, unknown> {
  const payload = { ...row.payload };
  // The relational column is authoritative even if stale JSON payload data
  // happens to contain an old publication timestamp.
  const publishedAt = row.published_at ?? undefined;
  delete payload.publishedAt;

  return {
    ...payload,
    id: row.id,
    slug: row.slug,
    status: row.status ?? 'published',
    ...(typeof publishedAt === 'string' && publishedAt ? { publishedAt } : {}),
  };
}


/**
 * RPC writes return the saved JSON payload rather than the relational row.
 * PostgreSQL JSONB preserves an explicit publishedAt: null, but the strict
 * application contract represents an unset optional timestamp by omission.
 */
export function toEditorialArticleRpcPayload(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Editorial article RPC returned a non-object payload.');
  }
  const payload = { ...(value as Record<string, unknown>) };
  if (payload.publishedAt === null) delete payload.publishedAt;
  return payload;
}
