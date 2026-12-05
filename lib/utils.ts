import type { Article, ArticleStatus, AssignmentStatus } from './types';
import { categories } from './data';

export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

export function formatDate(date?: string, withTime = false) {
  if (!date) return 'Belum diterbitkan';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat('ms-MY', {
    day: 'numeric', month: 'long', year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
    timeZone: 'Asia/Kuala_Lumpur',
  }).format(parsed);
}

export function formatShortDate(date?: string) {
  if (!date) return '—';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat('ms-MY', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' }).format(parsed);
}

export function todayLongDate() {
  return new Intl.DateTimeFormat('ms-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
}

export function getCategory(slug: string) {
  return categories.find((category) => category.slug === slug);
}

export function getCategoryName(slug: string) {
  return getCategory(slug)?.name ?? slug;
}

export function isPublicArticle(article: Article, now = Date.now()) {
  return article.status === 'published' && Boolean(article.publishedAt) && new Date(article.publishedAt!).getTime() <= now;
}

export function slugify(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 90) || `laporan-${Date.now()}`;
}

export function uid(prefix = 'id') {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${id}`;
}

export const articleStatusLabels: Record<ArticleStatus, string> = {
  draft: 'Draf', in_coverage: 'Dalam liputan', submitted: 'Laporan dihantar', pending_review: 'Menunggu semakan', revision: 'Pembetulan', approved: 'Diluluskan', scheduled: 'Dijadualkan', published: 'Diterbitkan', archived: 'Diarkibkan', retracted: 'Ditarik balik',
};

export const assignmentStatusLabels: Record<AssignmentStatus, string> = {
  new: 'Tugasan baharu', in_coverage: 'Dalam liputan', submitted: 'Laporan dihantar', pending_review: 'Semakan editor', revision: 'Pembetulan', approved: 'Diluluskan', completed: 'Selesai', cancelled: 'Dibatalkan',
};

export function readingTime(body: string) {
  return Math.max(1, Math.ceil(body.trim().split(/\s+/).length / 200));
}

export function truncate(value: string, length = 160) {
  return value.length > length ? `${value.slice(0, length).trim()}…` : value;
}
