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
  const publishedAt = row.published_at
    ?? (typeof payload.publishedAt === 'string' ? payload.publishedAt : undefined);
  delete payload.publishedAt;

  return {
    ...payload,
    id: row.id,
    slug: row.slug,
    status: row.status ?? 'published',
    ...(typeof publishedAt === 'string' && publishedAt ? { publishedAt } : {}),
  };
}
