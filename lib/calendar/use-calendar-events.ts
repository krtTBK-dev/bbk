'use client';

import { useSyncExternalStore } from 'react';
import { CALENDAR_EVENT, CALENDAR_KEY, type CalendarEvent } from './types';
import { mergeEvents, readCalendarStore } from './events';

/**
 * SUMBER REKOD UNTUK KOMPONEN AWAM (Pusingan 44)
 * =============================================
 * MASALAH YANG DIBETULKAN: membaca localStorage di dalam `useState` atau
 * `useEffect` menyebabkan ketidakpadanan hidrasi — pelayan menyiarkan
 * kalendar tanpa rekod editor, pelayar pula ada rekod. Akibatnya penanda
 * aktiviti dan kiraan rekod ketinggalan sehingga pengguna menekan sesuatu
 * (contohnya tukar bulan). Pembaca yang membuka halaman dan terus melihat
 * tarikh tersebut nampak "0 aktiviti" walaupun rekod wujud.
 *
 * `useSyncExternalStore` direka khas untuk kes ini: pelayan menggunakan
 * `getServerSnapshot` (senarai kosong), pelayar menggunakan `getSnapshot`
 * (data sebenar), dan React menjamin render semula selepas hidrasi.
 *
 * Cache identiti: `getSnapshot` mesti memulangkan rujukan yang SAMA selagi
 * data tidak berubah, jika tidak React menggelung render.
 */

const KOSONG: CalendarEvent[] = [];
const KOSONG_STORE: CalendarEvent[] = [];

/*
 * PEPIJAT YANG DIBETULKAN: `cacheRaw` dahulunya dimulakan dengan `null`,
 * iaitu nilai yang SAMA dengan "tiada kunci dalam localStorage". Pada
 * pelayar bersih, perbandingan `raw === cacheRaw` menjadi benar pada
 * panggilan pertama, jadi snapshot memulangkan senarai kosong dan rekod
 * artikel tidak pernah muncul. Sentinel `undefined` membezakan
 * "belum dibaca" daripada "tiada data".
 */
let cacheRaw: string | null | undefined = undefined;
let cacheEvents: CalendarEvent[] = KOSONG_STORE;

function bacaSnapshot(): CalendarEvent[] {
  if (typeof window === 'undefined') return KOSONG_STORE;
  const raw = window.localStorage.getItem(CALENDAR_KEY);
  if (raw === cacheRaw) return cacheEvents;
  cacheRaw = raw;
  cacheEvents = mergeEvents(readCalendarStore().events);
  return cacheEvents;
}

function langgan(panggil: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => panggil();
  window.addEventListener(CALENDAR_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(CALENDAR_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function useCalendarEvents(): CalendarEvent[] {
  return useSyncExternalStore(langgan, bacaSnapshot, () => KOSONG);
}
