/**
 * PENGIRAAN GRID BULANAN (Pusingan 44)
 * ====================================
 * Semua pengiraan menggunakan tarikh TULEN (tiada `new Date()` tempatan yang
 * boleh tersasar zon waktu). Minggu bermula ISNIN dan berakhir AHAD, seperti
 * kalendar kuda Malaysia.
 */

import { HIJRI_MONTHS, dayNumber, fromDayNumber, toHijri } from './hijri';

export const HARI_SINGKAT = ['Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu', 'Ahad'];
export const HARI_PENDEK = ['Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab', 'Ahd'];
export const BULAN_MS = [
  'Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun',
  'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember',
];

/** 'YYYY-MM-DD' bagi hari ini mengikut zon waktu Malaysia. */
export function todayIso(): string {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date());
}

/** 0 = Isnin … 6 = Ahad. */
export function weekdayIndex(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  const js = d.getUTCDay(); // 0 = Ahad
  return (js + 6) % 7;
}

export interface GridCell {
  iso: string;
  day: number;
  month: number;
  year: number;
  inMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
  hijriDay: number;
  hijriMonth: number;
  hijriMonthStart: boolean;
  hijriYear: number;
}

/** Bina grid 6×7 untuk bulan `month` (1–12) tahun `year`. */
export function buildMonthGrid(year: number, month: number, today = todayIso()): GridCell[] {
  const pertama = `${year}-${String(month).padStart(2, '0')}-01`;
  const mulaMinggu = weekdayIndex(pertama);
  const mula = dayNumber(pertama) - mulaMinggu;

  const cells: GridCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const iso = fromDayNumber(mula + i);
    const [y, m, d] = iso.split('-').map(Number);
    const h = toHijri(iso);
    cells.push({
      iso,
      day: d,
      month: m,
      year: y,
      inMonth: m === month && y === year,
      isToday: iso === today,
      isWeekend: i % 7 >= 5,
      hijriDay: h.day,
      hijriMonth: h.month,
      hijriMonthStart: h.day === 1,
      hijriYear: h.year,
    });
  }
  return cells;
}

/** Tukar `hijriMonth` (nombor) kepada nama. */
export function hijriMonthName(m: number): string {
  return HIJRI_MONTHS[m - 1] ?? '';
}

/** 'YYYY-MM' → { year, month } */
export function parseMonthKey(key: string): { year: number; month: number } {
  const [y, m] = key.split('-').map(Number);
  return { year: y, month: m };
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Bulan sebelum/selepas dengan betul merentasi tahun. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

export function formatIsoPanjang(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${BULAN_MS[m - 1]} ${y}`;
}
