/**
 * MODEL DATA KALENDAR KOMUNITI (Pusingan 44)
 * ===========================================
 * Bentuk data ini direka supaya boleh dipindahkan terus kepada Supabase
 * kemudian: satu jadual `calendar_events`, satu jadual `holidays`.
 * Tiada medan khusus localStorage di dalamnya.
 */

export type CalendarEventStatus =
  | 'akan-datang'
  | 'berlangsung'
  | 'selesai'
  | 'ditunda'
  | 'dibatalkan';

export const STATUS_LABEL: Record<CalendarEventStatus, string> = {
  'akan-datang': 'Akan Datang',
  berlangsung: 'Berlangsung',
  selesai: 'Selesai',
  ditunda: 'Ditunda',
  dibatalkan: 'Dibatalkan',
};

/** Sumber rekod: dicipta editor atau dijana daripada artikel. */
export type CalendarEventSource = 'editor' | 'artikel' | 'seed';

/** Jenis tarikh — membezakan tarikh kejadian daripada tarikh penerbitan. */
export type CalendarDateKind =
  | 'kejadian'
  | 'mesyuarat'
  | 'penerbitan';

export const DATE_KIND_LABEL: Record<CalendarDateKind, string> = {
  kejadian: 'Tarikh kejadian',
  mesyuarat: 'Tarikh mesyuarat',
  penerbitan: 'Tarikh penerbitan artikel',
};

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  /** Tarikh mula ISO 'YYYY-MM-DD' — tarikh utama kalendar. */
  startDate: string;
  /** Tarikh tamat untuk aktiviti berbilang hari. */
  endDate?: string;
  /** Masa 'HH:mm' jika diketahui. */
  startTime?: string;
  endTime?: string;
  location?: string;
  /** id kategori portal: sukan-rekreasi, agama, pendidikan, … */
  category: string;
  /** id biro: sports, religion, education, … */
  bureauId?: string;
  posterUrl?: string;
  status: CalendarEventStatus;
  registrationUrl?: string;
  /** Jenis tarikh utama — dipaparkan supaya pembaca tidak keliru. */
  dateKind: CalendarDateKind;
  /** Artikel asal jika rekod ini dijana daripada laporan BBK. */
  articleSlug?: string;
  articleTitle?: string;
  /** Kunci penduaan: satu artikel = satu rekod. */
  articleId?: string;
  source: CalendarEventSource;
  createdAt: string;
  updatedAt: string;
  /** Nama editor yang menyimpan (rujukan, bukan pengesahan identiti). */
  createdBy?: string;
  /** Catatan dalaman editor — tidak dipaparkan kepada pembaca. */
  internalNote?: string;
}

export interface CalendarStore {
  version: 2;
  events: CalendarEvent[];
  savedAt: string;
}

/** Medan yang boleh ditapis pada halaman awam. */
export interface CalendarFilter {
  category: string; // 'semua' atau slug kategori
  bureauId: string; // 'semua' atau id biro
  month: string; // 'YYYY-MM' atau 'semua'
  status: 'semua' | 'akan-datang' | 'selesai' | 'cuti';
}

export const CALENDAR_KEY = 'bbk-calendar-v1';
export const CALENDAR_EVENT = 'bbk-calendar-change';
