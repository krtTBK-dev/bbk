/**
 * TAKWIM HIJRI MALAYSIA (Pusingan 44)
 * ===================================
 * MASALAH: tiada satu pun algoritma aritmetik (Kuwaiti/tabular) atau takwim
 * Umm al-Qura yang sama dengan takwim rasmi Malaysia. Kedua-duanya tersasar
 * 1–2 hari berbanding tarikh yang diisytiharkan Jawatankuasa Penyemak Anak
 * Bulan Malaysia. Menggunakan algoritma itu akan menjadikan "Aidilfitri"
 * jatuh pada hari yang salah dalam kalendar — tidak boleh diterima.
 *
 * PENYELESAIAN: takwim BERJANGKAR. Tahun-tahun Hijri disusun semula supaya
 * hari pertama bulan yang mempunyai pengisytiharan rasmi Malaysia jatuh
 * TEPAT pada tarikh rasmi tersebut. Antara jangkar, panjang bulan diagihkan
 * 29/30 hari supaya jumlah hari sepadan tepat. Di luar julat jangkar
 * (2027 dan seterusnya), nilai dianggarkan dan UI melabelnya sebagai
 * anggaran sehingga tarikh rasmi diumumkan.
 *
 * JANGKAR 1446–1448 datang daripada tarikh cuti rasmi:
 *   1 Syawal 1446 = 31 Mac 2025 (Hari Raya Aidilfitri)
 *   1 Syawal 1447 = 21 Mac 2026 (Hari Raya Aidilfitri)
 *   1 Muharram 1447 = 27 Jun 2025 (Awal Muharam)
 *   1 Muharram 1448 = 17 Jun 2026 (Awal Muharam)
 *   12 Rabiulawal 1447 = 5 Sep 2025 (Maulidur Rasul) → 1 Rabiulawal = 25 Ogo 2025
 *   12 Rabiulawal 1448 = 25 Ogo 2026 (Maulidur Rasul) → 1 Rabiulawal = 14 Ogo 2026
 *   27 Rejab 1446 = 27 Jan 2025 (Israk Mikraj) → 1 Rejab = 1 Jan 2025
 *   27 Rejab 1447 = 17 Jan 2026 (Israk Mikraj) → 1 Rejab = 22 Dis 2025
 *   10 Zulhijjah 1446 = 7 Jun 2025 (Aidiladha) → 1 Zulhijjah = 29 Mei 2025
 *   10 Zulhijjah 1447 = 27 Mei 2026 (Aidiladha) → 1 Zulhijjah = 18 Mei 2026
 */

export interface HijriDate {
  year: number;
  month: number; // 1–12
  day: number; // 1–30
}

export const HIJRI_MONTHS = [
  'Muharram', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jamadilawal', 'Jamadilakhir',
  'Rejab', "Sya'ban", 'Ramadan', 'Syawal', 'Zulkaedah', 'Zulhijjah',
] as const;

/** Hari pertama bulan Hijri yang disahkan rasmi → tarikh Masihi. */
const ANCHORS: Array<{ h: HijriDate; iso: string }> = [
  { h: { year: 1446, month: 7, day: 1 }, iso: '2025-01-01' },
  { h: { year: 1446, month: 10, day: 1 }, iso: '2025-03-31' },
  { h: { year: 1446, month: 12, day: 1 }, iso: '2025-05-29' },
  { h: { year: 1447, month: 1, day: 1 }, iso: '2025-06-27' },
  { h: { year: 1447, month: 3, day: 1 }, iso: '2025-08-25' },
  { h: { year: 1447, month: 7, day: 1 }, iso: '2025-12-22' },
  { h: { year: 1447, month: 10, day: 1 }, iso: '2026-03-21' },
  { h: { year: 1447, month: 12, day: 1 }, iso: '2026-05-18' },
  { h: { year: 1448, month: 1, day: 1 }, iso: '2026-06-17' },
  { h: { year: 1448, month: 3, day: 1 }, iso: '2026-08-14' },
];

/** Tarikh Masihi → nombor hari mutlak (hari sejak 1970-01-01, UTC). */
export function dayNumber(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function fromDayNumber(n: number): string {
  const dt = new Date(n * 86400000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function monthIndex(h: HijriDate): number {
  return h.year * 12 + (h.month - 1);
}

/**
 * Panjang setiap bulan Hijri, dibina daripada jangkar.
 * Keputusan disimpan dalam cache supaya pengiraan hanya sekali.
 */
const monthStartCache = new Map<number, number>();

function buildMonthLengths(): Map<number, number> {
  const panjang = new Map<number, number>();
  for (let i = 0; i < ANCHORS.length - 1; i += 1) {
    const a = ANCHORS[i];
    const b = ANCHORS[i + 1];
    const bulanA = monthIndex(a.h);
    const bulanB = monthIndex(b.h);
    const jumlahBulan = bulanB - bulanA;
    const jumlahHari = dayNumber(b.iso) - dayNumber(a.iso);
    // Asas 29 hari sebulan; lebihan diagihkan supaya jumlah sepadan tepat.
    const lebihan = jumlahHari - 29 * jumlahBulan;
    for (let k = 0; k < jumlahBulan; k += 1) {
      const sebelum = Math.round((k * lebihan) / jumlahBulan);
      const selepas = Math.round(((k + 1) * lebihan) / jumlahBulan);
      panjang.set(bulanA + k, 29 + (selepas - sebelum));
    }
  }
  return panjang;
}

const PANJANG_BULAN = buildMonthLengths();

/** Panjang bulan Hijri. Di luar julat jangkar: pola 29/30 berselang. */
function panjangBulan(h: HijriDate): number {
  const idx = monthIndex(h);
  const tepat = PANJANG_BULAN.get(idx);
  if (tepat) return tepat;
  // Anggaran di luar jangkar: bulan ganjil 30 hari, genap 29 hari.
  return h.month % 2 === 1 ? 30 : 29;
}

const startCache = new Map<number, number>();

/** Hari mutlak bagi hari pertama bulan Hijri. */
function monthStart(h: HijriDate): number {
  const idx = monthIndex(h);
  const cached = startCache.get(idx);
  if (cached !== undefined) return cached;

  // Cari jangkar terdekat SEBELUM bulan ini.
  let base: { idx: number; start: number } | null = null;
  for (const a of ANCHORS) {
    const ai = monthIndex(a.h);
    if (ai <= idx && (!base || ai > base.idx)) base = { idx: ai, start: dayNumber(a.iso) };
  }

  let start: number;
  if (base && base.idx === idx) {
    start = base.start;
  } else if (base) {
    start = base.start;
    for (let i = base.idx; i < idx; i += 1) {
      const y = Math.floor(i / 12);
      const m = (i % 12) + 1;
      start += panjangBulan({ year: y, month: m, day: 1 });
    }
  } else {
    // Sebelum jangkar pertama: undur menggunakan pola anggaran.
    const first = ANCHORS[0];
    start = dayNumber(first.iso);
    for (let i = monthIndex(first.h) - 1; i >= idx; i -= 1) {
      const y = Math.floor(i / 12);
      const m = (i % 12) + 1;
      start -= panjangBulan({ year: y, month: m, day: 1 });
    }
  }
  startCache.set(idx, start);
  return start;
}

/** Tarikh Masihi (ISO) → Hijri. */
export function toHijri(iso: string): HijriDate {
  const target = dayNumber(iso);
  const greg = iso.slice(0, 10).split('-').map(Number);
  // Anggaran awal tahun Hijri ≈ (tahun Masihi − 622) × 33/32
  let year = Math.floor(((greg[0] - 622) * 33) / 32);
  /*
   * CARIAN MONOTONIK. Versi pertama menggunakan gelung dua hala yang boleh
   * berayun (tahun += 1 kemudian tahun -= 1 berulang) dan berhenti pada
   * tahun yang salah — punca label Hijri tersasar. monthStart() sentiasa
   * menaik, jadi carian satu arah ini sentiasa menamatkan dan tepat.
   */
  while (monthStart({ year: year + 1, month: 1, day: 1 }) <= target) year += 1;
  while (monthStart({ year, month: 1, day: 1 }) > target) year -= 1;

  let month = 1;
  for (let m = 12; m >= 1; m -= 1) {
    if (monthStart({ year, month: m, day: 1 }) <= target) {
      month = m;
      break;
    }
  }
  const day = target - monthStart({ year, month, day: 1 }) + 1;
  return { year, month, day };
}

/** Hijri → tarikh Masihi ISO. */
export function hijriToIso(h: HijriDate): string {
  const max = panjangBulan(h);
  const day = Math.min(Math.max(1, h.day), max);
  return fromDayNumber(monthStart({ ...h, day: 1 }) + day - 1);
}

export function hijriLabel(h: HijriDate): string {
  return `${h.day} ${HIJRI_MONTHS[h.month - 1]} ${h.year}`;
}

/** Label ringkas untuk sel kalendar: "12 Rejab". */
export function hijriShort(h: HijriDate): string {
  return `${h.day} ${HIJRI_MONTHS[h.month - 1]}`;
}

/** Adakah tarikh ini dalam julat yang disahkan rasmi (bukan anggaran)? */
export function isHijriVerified(iso: string): boolean {
  const first = dayNumber(ANCHORS[0].iso);
  const last = dayNumber(ANCHORS[ANCHORS.length - 1].iso);
  const d = dayNumber(iso);
  return d >= first && d < last + 60;
}

export interface HijriEvent {
  month: number;
  day: number;
  name: string;
  note: string;
}

/** Peristiwa penting takwim Hijri (bulan, hari). */
export const HIJRI_EVENTS: HijriEvent[] = [
  { month: 1, day: 1, name: 'Awal Muharram', note: 'Tahun baharu Hijri' },
  { month: 1, day: 10, name: 'Hari Asyura', note: 'Puasa sunat' },
  { month: 3, day: 12, name: 'Maulidur Rasul', note: 'Keputeraan Nabi Muhammad S.A.W.' },
  { month: 7, day: 27, name: 'Israk dan Mikraj', note: 'Perjalanan malam' },
  { month: 9, day: 1, name: 'Awal Ramadan', note: 'Bulan puasa' },
  { month: 9, day: 17, name: 'Nuzul Al-Quran', note: 'Penurunan Al-Quran' },
  { month: 10, day: 1, name: 'Hari Raya Aidilfitri', note: '1 Syawal' },
  { month: 12, day: 9, name: 'Hari Arafah', note: 'Puasa sunat Arafah' },
  { month: 12, day: 10, name: 'Hari Raya Aidiladha', note: '10 Zulhijjah' },
];

export function hijriEventsOn(iso: string): HijriEvent[] {
  const h = toHijri(iso);
  return HIJRI_EVENTS.filter((e) => e.month === h.month && e.day === h.day);
}
