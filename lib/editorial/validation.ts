import type { Article } from '../types.js';

const ARTICLE_STATUSES = new Set([
  'draft', 'in_coverage', 'submitted', 'pending_review', 'revision',
  'approved', 'scheduled', 'published', 'archived', 'retracted',
]);
const REVIEW_ACTIONS = new Set([
  'submitted', 'edited', 'revision_requested', 'approved', 'rejected',
  'published', 'scheduled', 'archived', 'retracted', 'corrected',
]);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID = /^[A-Za-z0-9_-]{1,120}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, maxLength: number, allowEmpty = true): value is string {
  return typeof value === 'string' && value.length <= maxLength && (allowEmpty || Boolean(value.trim()));
}

function validImageReference(value: unknown): value is string {
  if (!boundedString(value, 2048)) return false;
  if (!value) return true;
  if (value.startsWith('/') && !value.startsWith('//')) return !/[\u0000-\u001f\\]/.test(value);
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function validOptionalDate(value: unknown): boolean {
  // SQL NULL is returned as JSON null for nullable date columns such as
  // published_at. It means "not set", not a malformed timestamp.
  return value === undefined || value === null
    || (typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)));
}

function validCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validHttpsUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function validRecordMeta(value: unknown): boolean {
  if (!isRecord(value) || !boundedString(value.jenis, 240, false)) return false;
  return ['tarikh', 'masa', 'tempat', 'penganjur', 'pengerusi', 'pencatat', 'hadir', 'dokumen']
    .every((key) => value[key] === undefined || boundedString(value[key], 2000));
}

/** Validate values that the public JSON projection and portal render as text/arrays. */
export function validateEditorialArticle(value: unknown): value is Article {
  if (!isRecord(value)
      || typeof value.id !== 'string' || !ID.test(value.id)
      || typeof value.slug !== 'string' || !SLUG.test(value.slug)
      || !boundedString(value.title, 180, false)
      || !boundedString(value.summary, 2000)
      || !boundedString(value.body, 250_000, false)
      || typeof value.category !== 'string' || !SLUG.test(value.category)
      || !boundedString(value.reporterId, 120)
      || !boundedString(value.reporterName, 160, false)
      || !validImageReference(value.heroImage)
      || !boundedString(value.imageCredit, 240)
      || !Array.isArray(value.additionalImages) || value.additionalImages.length > 50
      || !value.additionalImages.every(validImageReference)
      || !validCalendarDate(value.coverageDate)
      || !validOptionalDate(value.createdAt) || typeof value.createdAt !== 'string'
      || !validOptionalDate(value.updatedAt) || typeof value.updatedAt !== 'string'
      || typeof value.status !== 'string' || !ARTICLE_STATUSES.has(value.status)
      || !boundedString(value.sources, 50_000)
      || !['editorPick', 'lead', 'specialReport', 'photoStory', 'sponsored'].every((key) => typeof value[key] === 'boolean')) {
    return false;
  }

  const optionalStringLimits: Record<string, number> = {
    bureauId: 120, imageSourceUrl: 2048, publicSources: 50_000, correctionNote: 4000,
    correctedAt: 40, reviewNote: 4000, videoUrl: 2048, assignmentId: 120, replacementNote: 4000,
  };
  for (const [key, maxLength] of Object.entries(optionalStringLimits)) {
    if (value[key] !== undefined && !boundedString(value[key], maxLength)) return false;
  }
  if (!validOptionalDate(value.publishedAt) || !validOptionalDate(value.scheduledAt)
      || !validOptionalDate(value.correctedAt)
      || (value.recordDate !== undefined && !validCalendarDate(value.recordDate))) return false;
  if (value.videoUrl !== undefined && value.videoUrl !== '' && !validHttpsUrl(String(value.videoUrl))) return false;
  if (value.imageSourceUrl !== undefined && value.imageSourceUrl !== '' && !validHttpsUrl(String(value.imageSourceUrl))) return false;
  if (value.contentLabel !== undefined && !['kajian-sumber-awam', 'rencana-latar', 'rekod-terdahulu'].includes(String(value.contentLabel))) return false;
  if (value.recordKind !== undefined && !['aktiviti', 'mesyuarat', 'arkib'].includes(String(value.recordKind))) return false;
  if (value.editorFlags !== undefined && (!Array.isArray(value.editorFlags)
      || value.editorFlags.length > 50 || !value.editorFlags.every((item) => boundedString(item, 500)))) return false;
  if (value.imageCaptions !== undefined && (!Array.isArray(value.imageCaptions)
      || value.imageCaptions.length > 50 || !value.imageCaptions.every((item) => boundedString(item, 1000)))) return false;
  if (value.quote !== undefined && (!isRecord(value.quote)
      || !boundedString(value.quote.text, 4000, false)
      || !boundedString(value.quote.speaker, 240, false)
      || (value.quote.designation !== undefined && !boundedString(value.quote.designation, 240)))) return false;
  if (value.recordMeta !== undefined && !validRecordMeta(value.recordMeta)) return false;

  return true;
}

export function validateEditorialReview(value: unknown, articleId: string): value is Record<string, unknown> {
  return isRecord(value)
    && typeof value.id === 'string' && ID.test(value.id)
    && value.articleId === articleId
    && boundedString(value.editorName, 160, false)
    && typeof value.action === 'string' && REVIEW_ACTIONS.has(value.action)
    && boundedString(value.note, 1000, false)
    && typeof value.createdAt === 'string' && validOptionalDate(value.createdAt);
}

export function validateArticleWrite(article: unknown, review: unknown) {
  if (!validateEditorialArticle(article)) return 'Maklumat artikel tidak lengkap atau tidak sah.';
  if (!validateEditorialReview(review, article.id)) return 'Semakan yang sah dan sepadan dengan artikel diperlukan.';
  return null;
}

const SITE_SETTINGS_KEYS = new Set([
  'editorName', 'organizationVerified', 'facebookUrl', 'instagramUrl', 'whatsappUrl', 'contactEmail',
]);
const ANNOUNCEMENT_KEYS = new Set(['id', 'text', 'articleSlug', 'active', 'priority', 'createdAt']);

function validSiteUrl(value: unknown): boolean {
  return boundedString(value, 500)
    && (value === '' || (value.startsWith('https://') && validHttpsUrl(value)));
}

/** Validate the full site-content RPC contract before making a database call. */
export function validateSiteContentWrite(value: unknown): string | null {
  if (!isRecord(value)
      || Object.keys(value).some((key) => !['settings', 'announcements'].includes(key))
      || !isRecord(value.settings)
      || Object.keys(value.settings).some((key) => !SITE_SETTINGS_KEYS.has(key))
      || !Array.isArray(value.announcements)
      || new TextEncoder().encode(JSON.stringify(value)).byteLength > 262_144) {
    return 'Tetapan/pengumuman tidak sah atau melebihi 256 KiB.';
  }

  const settings = value.settings;
  const urlKeys = ['facebookUrl', 'instagramUrl', 'whatsappUrl'];
  if (!boundedString(settings.editorName, 120)
      || typeof settings.organizationVerified !== 'boolean'
      || !urlKeys.every((key) => validSiteUrl(settings[key]))
      || !boundedString(settings.contactEmail, 254)) {
    return 'Medan tetapan penerbitan tidak sah.';
  }

  const seenIds = new Set<string>();
  for (const announcement of value.announcements) {
    if (!isRecord(announcement)
        || Object.keys(announcement).some((key) => !ANNOUNCEMENT_KEYS.has(key))
        || !boundedString(announcement.id, 120, false)
        || !boundedString(announcement.text, 500, false)
        || typeof announcement.active !== 'boolean'
        || (announcement.priority !== 'important' && announcement.priority !== 'urgent')
        || typeof announcement.createdAt !== 'string'
        || (announcement.articleSlug !== undefined && announcement.articleSlug !== null
          && (typeof announcement.articleSlug !== 'string' || !SLUG.test(announcement.articleSlug)))) {
      return 'Senarai pengumuman tidak sah.';
    }
    if (seenIds.has(announcement.id)) return 'ID pengumuman mesti unik.';
    seenIds.add(announcement.id);
  }

  return null;
}
