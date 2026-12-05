/**
 * STORAN & GABUNGAN REKOD KALENDAR (Pusingan 44)
 * ==============================================
 * HAD PENTING (dinyatakan juga dalam UI): data ini disimpan dalam
 * `localStorage` — hanya wujud pada pelayar/peranti yang sama. Ia BUKAN
 * arkib global dan TIDAK boleh dilihat oleh pembaca pada peranti lain.
 * Struktur direka supaya boleh dipindah ke Supabase tanpa bina semula.
 */

import { seedArticles } from '@/lib/data';
import type { Article } from '@/lib/types';
import { seedCalendarEvents } from './seed-events';
import {
  CALENDAR_EVENT,
  CALENDAR_KEY,
  type CalendarDateKind,
  type CalendarEvent,
  type CalendarStore,
} from './types';

const now = () => new Date().toISOString();

/** Aktiviti berjadual daripada dokumen rasmi (contoh: bowling 23 Dis). */
export function seedEvents(): CalendarEvent[] {
  return seedCalendarEvents.map((e) => ({ ...e }));
}

export function defaultCalendarStore(): CalendarStore {
  return { version: 2, events: [], savedAt: now() };
}

function isEvent(value: unknown): value is CalendarEvent {
  if (!value || typeof value !== 'object') return false;
  const e = value as Partial<CalendarEvent>;
  return typeof e.id === 'string' && typeof e.title === 'string' && typeof e.startDate === 'string';
}

/** Baca storan editor. Data rosak tidak dibuang secara senyap — ditapis. */
export function readCalendarStore(): CalendarStore {
  if (typeof window === 'undefined') return defaultCalendarStore();
  try {
    const raw = window.localStorage.getItem(CALENDAR_KEY);
    if (!raw) return defaultCalendarStore();
    const parsed = JSON.parse(raw) as Partial<CalendarStore>;
    const events = Array.isArray(parsed.events) ? parsed.events.filter(isEvent) : [];
    return { version: 2, events, savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : now() };
  } catch {
    return defaultCalendarStore();
  }
}

export function writeCalendarStore(store: CalendarStore): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(CALENDAR_KEY, JSON.stringify({ ...store, savedAt: now() }));
  window.dispatchEvent(new Event(CALENDAR_EVENT));
}

/**
 * JANA REKOD DARIPADA ARTIKEL BBK
 * -------------------------------
 * Peraturan (arahan editor):
 *  A. Rekod dijana hanya jika artikel mempunyai tarikh yang SAH.
 *  B. Tarikh kejadian (`recordDate`) diutamakan, BUKAN tarikh penerbitan.
 *  C. Jika hanya tarikh penerbitan ada, rekod dilabel `penerbitan`.
 *  D. Tiada tarikh direka: artikel tanpa tarikh sah tidak masuk kalendar.
 *  E. Satu artikel = satu rekod (tiada pendua) — id dikira daripada artikel.
 */
export function articleToEvent(article: Article): CalendarEvent | null {
  const recordDate = (article as Article & { recordDate?: string }).recordDate;
  const recordKind = (article as Article & { recordKind?: string }).recordKind;
  const publishedAt = article.publishedAt;

  if (article.status !== 'published') return null;

  /*
   * PENTING — SIAPA YANG MASUK KALENDAR
   * ------------------------------------
   * Hanya LAPORAN KRT (yang mempunyai `recordDate` atau `recordKind`)
   * dijana secara automatik. Empat rencana kajian/ilustrasi tidak mempunyai
   * dokumen kejadian, dan tarikh terbitnya BUKAN tarikh aktiviti. Menjana
   * rekod daripada tarikh terbit rencana itu akan mencampurkan artikel
   * pendapat dengan rekod komuniti — dan itu melanggar arahan editorial
   * supaya tarikh terbit tidak dianggap tarikh kejadian.
   *
   * Rekod lama yang tidak dijana secara automatik masih boleh dimasukkan
   * oleh editor melalui pautan artikel, satu demi satu.
   */
  /*
   * Pusingan 47 — arahan editor: "pastikan setiap tarikh di dalam portal ini
   * di-linkkan ke kalendar secara automatik". Semua artikel yang diterbitkan
   * dan mempunyai TARIKH SAH kini dijana. Jika tiada tarikh kejadian,
   * tarikh penerbitan digunakan dan DILABELKAN `Tarikh penerbitan artikel`
   * supaya pembaca tidak menyangka ia tarikh aktiviti.
   * Artikel tanpa tarikh sah tetap TIDAK direka tarikhnya.
   */
  const adaTarikhKejadian = Boolean(recordDate && /^\d{4}-\d{2}-\d{2}/.test(recordDate));

  const kind: CalendarDateKind = adaTarikhKejadian
    ? (recordKind === 'mesyuarat' ? 'mesyuarat' : 'kejadian')
    : 'penerbitan';
  const tanggal = adaTarikhKejadian ? recordDate : publishedAt;

  if (!tanggal || !/^\d{4}-\d{2}-\d{2}/.test(tanggal)) return null;

  const date = tanggal.slice(0, 10);

  return {
    id: `artikel-${article.id}`,
    title: article.title,
    description: article.summary,
    startDate: date,
    category: article.category,
    bureauId: article.bureauId,
    status: 'selesai',
    dateKind: kind,
    articleSlug: article.slug,
    articleTitle: article.title,
    articleId: article.id,
    source: 'artikel',
    createdAt: article.createdAt ?? date,
    updatedAt: article.updatedAt ?? date,
  };
}

/**
 * Artikel daripada Newsroom pada peranti ini (termasuk artikel yang
 * dicipta editor). Dibaca dengan berhati-hati: jika storan tiada atau
 * rosak, senarai seed digunakan — tiada kegagalan.
 */
function editorArticles(): Article[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem('bbk-newsroom-v19');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { articles?: Article[] };
    return Array.isArray(parsed.articles) ? parsed.articles : [];
  } catch {
    return [];
  }
}

/** Semua rekod daripada artikel yang layak (seed + artikel editor). */
export function articleEvents(): CalendarEvent[] {
  const semua = [...seedArticles, ...editorArticles()];
  const dilihat = new Set<string>();
  const hasil: CalendarEvent[] = [];
  for (const article of semua) {
    if (dilihat.has(article.id)) continue;
    dilihat.add(article.id);
    const e = articleToEvent(article);
    if (e) hasil.push(e);
  }
  return hasil;
}

/**
 * GABUNG: rekod editor + rekod artikel + rekod sejarah.
 * Penduaan dicegah mengikut `articleId` — rekod editor yang dipautkan kepada
 * artikel yang sama akan MENGGANTIKAN rekod janaan supaya suntingan editor
 * tidak hilang dan rekod tidak berganda.
 */
export function mergeEvents(editorEvents: CalendarEvent[]): CalendarEvent[] {
  const generated = [...seedEvents(), ...articleEvents()];
  const byArticle = new Map<string, CalendarEvent>();

  // Rekod editor yang dipautkan kepada artikel diutamakan.
  for (const e of editorEvents) {
    if (e.articleId) byArticle.set(e.articleId, e);
  }

  const hasil: CalendarEvent[] = [];
  for (const g of generated) {
    const editorPunya = g.articleId ? byArticle.get(g.articleId) : undefined;
    hasil.push(editorPunya ?? g);
  }

  // Rekod editor yang tidak berkaitan artikel.
  for (const e of editorEvents) {
    if (!e.articleId) hasil.push(e);
    else if (!generated.some((g) => g.articleId === e.articleId)) hasil.push(e);
  }

  return hasil.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/** Adakah tarikh ini dalam julat aktiviti (termasuk berbilang hari)? */
export function coversDate(event: CalendarEvent, iso: string): boolean {
  const mula = event.startDate;
  const tamat = event.endDate && event.endDate > event.startDate ? event.endDate : event.startDate;
  return iso >= mula && iso <= tamat;
}

export function newEventId(): string {
  return `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
