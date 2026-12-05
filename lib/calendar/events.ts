import type { Article } from '@/lib/types';
import type { CalendarDateKind, CalendarEvent } from './types';

/** Tukar artikel awam bertarikh kepada satu entri kalendar. */
export function articleToEvent(article: Article): CalendarEvent | null {
  if (article.status !== 'published') return null;
  const recordDate = article.recordDate;
  const hasEventDate = Boolean(recordDate && /^\d{4}-\d{2}-\d{2}/.test(recordDate));
  const date = hasEventDate ? recordDate : article.publishedAt;
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return null;

  const dateKind: CalendarDateKind = hasEventDate
    ? (article.recordKind === 'mesyuarat' ? 'mesyuarat' : 'kejadian')
    : 'penerbitan';
  const day = date.slice(0, 10);
  return {
    id: `artikel-${article.id}`,
    title: article.title,
    description: article.summary,
    startDate: day,
    category: article.category,
    bureauId: article.bureauId,
    status: 'selesai',
    dateKind,
    articleSlug: article.slug,
    articleTitle: article.title,
    articleId: article.id,
    source: 'artikel',
    createdAt: article.createdAt || day,
    updatedAt: article.updatedAt || day,
  };
}

/** Adakah tarikh ini dalam julat aktiviti (termasuk berbilang hari)? */
export function coversDate(event: CalendarEvent, iso: string): boolean {
  const mula = event.startDate;
  const tamat = event.endDate && event.endDate > event.startDate ? event.endDate : event.startDate;
  return iso >= mula && iso <= tamat;
}
