/**
 * AKTIVITI BERJADUAL DARIPADA DOKUMEN RASMI (Pusingan 47)
 * =======================================================
 * Masalah yang dibetulkan editor: kejohanan bowling 23 Disember 2026
 * TIDAK muncul dalam kalendar walaupun ia aktiviti akan datang.
 *
 * Punca: laporan bowling mempunyai `recordDate` 2 Disember 2026 — iaitu
 * tarikh MESYUARAT yang merancang pertandingan, bukan tarikh pertandingan.
 * Sistem hanya menjana satu rekod daripada satu artikel, jadi tarikh
 * sebenar acara (23 Dis) tidak pernah masuk kalendar.
 *
 * Setiap fakta di bawah diambil terus daripada dokumen KRT yang dibekalkan.
 * TIADA tarikh, tempat atau angka direka. Percanggahan antara dua dokumen
 * dinyatakan dalam `internalNote` / `description` — tidak diselesaikan
 * secara diam-diam.
 */

import type { CalendarEvent } from './types';

export const seedCalendarEvents: CalendarEvent[] = [
  {
    id: 'seed-bowling-23-dis-2026',
    title: 'Pertandingan Bowling Biro Sukan KRT',
    description:
      'Pertandingan bowling anjuran Biro Sukan KRT Taman Bukit Kepayang. Tempoh permainan dijangka 1.5 hingga 2 jam. '
      + 'Dokumen menyatakan dua versi masa dan tempat: minit mesyuarat mencatat 8.00 malam di pusat boling Mydin S2, '
      + 'manakala poster rasmi menyatakan 7.45 malam di Ole-Ole SuperBowl, Mydin Seremban 2.',
    startDate: '2026-12-23',
    startTime: '20:00',
    location: 'Ole-Ole SuperBowl, Mydin Seremban 2',
    category: 'sukan-rekreasi',
    bureauId: 'sports',
    status: 'akan-datang',
    dateKind: 'kejadian',
    articleSlug: 'biro-sukan-rancang-pertandingan-bowling-disember-2026',
    articleTitle: 'Biro Sukan rancang pertandingan bowling 23 Disember 2026',
    source: 'seed',
    createdAt: '2026-12-02T00:00:00+08:00',
    updatedAt: '2026-12-02T00:00:00+08:00',
    internalNote:
      'Pendaftaran ditutup 12 Disember 2026, 12.00 tengah hari. Deposit kaunter RM150 sebelum 13 Disember. '
      + 'Yuran RM35 seorang, sasaran 45 peserta. Sumber: minit mesyuarat Biro Sukan 2 Disember 2026 + poster rasmi.',
  },
];
