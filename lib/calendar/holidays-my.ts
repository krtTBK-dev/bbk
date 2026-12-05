/**
 * CUTI UMUM MALAYSIA & NEGERI SEMBILAN (Pusingan 44)
 * ==================================================
 * SUMBER — semua tarikh di bawah diambil daripada senarai Hari Kelepasan Am
 * yang diterbitkan oleh Bahagian Kabinet, Perlembagaan dan Perhubungan
 * Antara Kerajaan (BKPP), Jabatan Perdana Menteri (kabinet.gov.my) dan
 * disilang dengan senarai cuti negeri Negeri Sembilan.
 *
 * TIADA tarikh direka. Setiap tahun disimpan sebagai data berasingan supaya
 * senarai boleh dikemas kini setiap tahun TANPA mengubah kod paparan.
 *
 * Tahun yang ada: 2025, 2026, 2027 (+ cuti berulang tetap).
 * Untuk tahun yang belum dimasukkan, kalendar memaparkan notis "senarai cuti
 * tahun ini belum dimasukkan" — ia TIDAK meneka tarikh.
 */

export type HolidayScope = 'persekutuan' | 'negeri';
export type HolidayKind = 'umum' | 'islam' | 'gantian';

export interface Holiday {
  /** Tarikh ISO 'YYYY-MM-DD'. */
  date: string;
  name: string;
  scope: HolidayScope;
  /** Negeri terlibat; kosong = semua negeri. */
  states: string[];
  kind: HolidayKind;
  /** Catatan sumber/ketidakpastian. */
  note?: string;
}

const NS = ['Negeri Sembilan'];
const ALL = ['Semua negeri'];

/** Cuti 2025 — Negeri Sembilan. */
const H2025: Holiday[] = [
  { date: '2025-01-01', name: 'Tahun Baharu', scope: 'negeri', states: ['Semua negeri kecuali Johor, Kedah, Kelantan, Perlis, Terengganu'], kind: 'umum' },
  { date: '2025-01-14', name: 'Hari Keputeraan Yang di-Pertuan Besar Negeri Sembilan', scope: 'negeri', states: NS, kind: 'umum' },
  { date: '2025-01-27', name: 'Israk dan Mikraj', scope: 'negeri', states: ['Kedah', 'Negeri Sembilan', 'Perlis', 'Terengganu'], kind: 'islam' },
  { date: '2025-01-29', name: 'Tahun Baharu Cina', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2025-01-30', name: 'Tahun Baharu Cina (Hari Kedua)', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2025-02-11', name: 'Hari Thaipusam', scope: 'negeri', states: ['Johor', 'Negeri Sembilan', 'Perak', 'Pulau Pinang', 'Selangor', 'W.P. Kuala Lumpur', 'Putrajaya'], kind: 'umum' },
  { date: '2025-03-31', name: 'Hari Raya Aidilfitri', scope: 'persekutuan', states: ALL, kind: 'islam', note: 'Tarikh tertakluk kepada pengisytiharan rasmi' },
  { date: '2025-04-01', name: 'Hari Raya Aidilfitri (Hari Kedua)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2025-05-01', name: 'Hari Pekerja', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2025-05-12', name: 'Hari Wesak', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2025-06-02', name: 'Hari Keputeraan Seri Paduka Baginda Yang di-Pertuan Agong', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2025-06-07', name: 'Hari Raya Qurban (Aidiladha)', scope: 'persekutuan', states: ALL, kind: 'islam', note: 'Tarikh tertakluk kepada pengisytiharan rasmi' },
  { date: '2025-06-27', name: 'Awal Muharam (Maal Hijrah)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2025-08-31', name: 'Hari Kebangsaan', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2025-09-05', name: 'Hari Keputeraan Nabi Muhammad S.A.W. (Maulidur Rasul)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2025-09-16', name: 'Hari Malaysia', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2025-10-20', name: 'Hari Deepavali', scope: 'persekutuan', states: ['Semua negeri kecuali Sarawak'], kind: 'umum' },
  { date: '2025-12-25', name: 'Hari Krismas', scope: 'persekutuan', states: ALL, kind: 'umum' },
];

/** Cuti 2026 — Negeri Sembilan. */
const H2026: Holiday[] = [
  { date: '2026-01-01', name: 'Tahun Baharu', scope: 'negeri', states: ['Semua negeri kecuali Johor, Kedah, Kelantan, Perlis, Terengganu'], kind: 'umum' },
  { date: '2026-01-14', name: 'Hari Keputeraan Yang di-Pertuan Besar Negeri Sembilan', scope: 'negeri', states: NS, kind: 'umum' },
  { date: '2026-01-17', name: 'Israk dan Mikraj', scope: 'negeri', states: ['Kedah', 'Negeri Sembilan', 'Perlis', 'Terengganu'], kind: 'islam' },
  { date: '2026-02-01', name: 'Hari Thaipusam', scope: 'negeri', states: ['Johor', 'Negeri Sembilan', 'Perak', 'Pulau Pinang', 'Selangor', 'W.P. Kuala Lumpur', 'Putrajaya'], kind: 'umum' },
  { date: '2026-02-02', name: 'Cuti Ganti Hari Thaipusam', scope: 'negeri', states: ['Johor', 'Negeri Sembilan', 'Perak', 'Pulau Pinang', 'Selangor', 'W.P. Kuala Lumpur', 'Putrajaya'], kind: 'gantian' },
  { date: '2026-02-17', name: 'Tahun Baharu Cina', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2026-02-18', name: 'Tahun Baharu Cina (Hari Kedua)', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2026-03-21', name: 'Hari Raya Aidilfitri', scope: 'persekutuan', states: ALL, kind: 'islam', note: 'Tarikh tertakluk kepada pengisytiharan rasmi' },
  { date: '2026-03-22', name: 'Hari Raya Aidilfitri (Hari Kedua)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2026-03-23', name: 'Cuti Ganti Hari Raya Aidilfitri', scope: 'negeri', states: ['Kedah', 'Kelantan', 'Terengganu', 'Perak', 'Negeri Sembilan', 'Selangor', 'Pulau Pinang', 'Melaka', 'Pahang', 'Perlis', 'Johor', 'Sabah', 'Sarawak'], kind: 'gantian' },
  { date: '2026-05-01', name: 'Hari Pekerja', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2026-05-27', name: 'Hari Raya Haji (Aidiladha)', scope: 'persekutuan', states: ALL, kind: 'islam', note: 'Tarikh tertakluk kepada pengisytiharan rasmi' },
  { date: '2026-05-31', name: 'Hari Wesak', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2026-06-01', name: 'Hari Keputeraan Rasmi Seri Paduka Baginda Yang di-Pertuan Agong', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2026-06-02', name: 'Cuti Ganti Hari Wesak', scope: 'negeri', states: ['Johor', 'Perak', 'Pulau Pinang', 'Selangor', 'Negeri Sembilan', 'Melaka', 'Kedah'], kind: 'gantian' },
  { date: '2026-06-17', name: 'Awal Muharam (Maal Hijrah)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2026-08-25', name: 'Hari Keputeraan Nabi Muhammad S.A.W. (Maulidur Rasul)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2026-08-31', name: 'Hari Kebangsaan', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2026-09-16', name: 'Hari Malaysia', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2026-11-08', name: 'Hari Deepavali', scope: 'persekutuan', states: ['Semua negeri kecuali Sarawak'], kind: 'umum' },
  { date: '2026-11-09', name: 'Cuti Ganti Hari Deepavali', scope: 'negeri', states: ['Johor', 'Perak', 'Pulau Pinang', 'Selangor', 'Negeri Sembilan', 'Melaka', 'Kedah', 'Pahang', 'Perlis'], kind: 'gantian' },
  { date: '2026-12-25', name: 'Hari Krismas', scope: 'persekutuan', states: ALL, kind: 'umum' },
];

/** Cuti 2027 — Negeri Sembilan. */
const H2027: Holiday[] = [
  { date: '2027-01-01', name: 'Tahun Baharu', scope: 'negeri', states: ['Semua negeri kecuali Johor, Kedah, Kelantan, Perlis, Terengganu'], kind: 'umum' },
  { date: '2027-01-06', name: 'Israk dan Mikraj', scope: 'negeri', states: ['Kedah', 'Negeri Sembilan', 'Perlis', 'Terengganu'], kind: 'islam' },
  { date: '2027-01-14', name: 'Hari Keputeraan Yang di-Pertuan Besar Negeri Sembilan', scope: 'negeri', states: NS, kind: 'umum', note: 'Tarikh perlu disahkan dengan pengumuman negeri' },
  { date: '2027-02-06', name: 'Tahun Baharu Cina', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2027-02-07', name: 'Tahun Baharu Cina (Hari Kedua)', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2027-03-10', name: 'Hari Raya Aidilfitri', scope: 'persekutuan', states: ALL, kind: 'islam', note: 'Tarikh tertakluk kepada pengisytiharan rasmi' },
  { date: '2027-03-11', name: 'Hari Raya Aidilfitri (Hari Kedua)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2027-05-01', name: 'Hari Pekerja', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2027-05-17', name: 'Hari Raya Haji (Aidiladha)', scope: 'persekutuan', states: ALL, kind: 'islam', note: 'Tarikh tertakluk kepada pengisytiharan rasmi' },
  { date: '2027-05-20', name: 'Hari Wesak', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2027-06-07', name: 'Awal Muharam (Maal Hijrah)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2027-06-07', name: 'Hari Keputeraan Rasmi Seri Paduka Baginda Yang di-Pertuan Agong', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2027-08-15', name: 'Hari Keputeraan Nabi Muhammad S.A.W. (Maulidur Rasul)', scope: 'persekutuan', states: ALL, kind: 'islam' },
  { date: '2027-08-31', name: 'Hari Kebangsaan', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2027-09-16', name: 'Hari Malaysia', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2027-10-29', name: 'Hari Deepavali', scope: 'persekutuan', states: ['Semua negeri kecuali Sarawak'], kind: 'umum' },
  { date: '2027-12-25', name: 'Hari Krismas', scope: 'persekutuan', states: ALL, kind: 'umum' },
  { date: '2027-12-26', name: 'Israk dan Mikraj', scope: 'negeri', states: ['Kedah', 'Negeri Sembilan', 'Perlis', 'Terengganu'], kind: 'islam' },
];

export const HOLIDAYS_BY_YEAR: Record<number, Holiday[]> = {
  2025: H2025,
  2026: H2026,
  2027: H2027,
};

export const HOLIDAY_YEARS = Object.keys(HOLIDAYS_BY_YEAR).map(Number).sort();

/** Semua cuti bagi satu tahun, disusun mengikut tarikh. */
export function holidaysForYear(year: number): Holiday[] {
  return [...(HOLIDAYS_BY_YEAR[year] ?? [])].sort((a, b) => a.date.localeCompare(b.date));
}

/** Cuti pada tarikh ISO tertentu. */
export function holidaysOn(iso: string): Holiday[] {
  const year = Number(iso.slice(0, 4));
  return holidaysForYear(year).filter((h) => h.date === iso);
}

/** Adakah tahun ini mempunyai senarai cuti yang disahkan? */
export function hasHolidayData(year: number): boolean {
  return Boolean(HOLIDAYS_BY_YEAR[year]);
}

export const HOLIDAY_SOURCE = {
  nama: 'Bahagian Kabinet, Perlembagaan dan Perhubungan Antara Kerajaan (BKPP), Jabatan Perdana Menteri',
  url: 'https://www.kabinet.gov.my/hari-kelepasan-am/',
  negeri: 'Negeri Sembilan',
  liputan: '2025, 2026, 2027',
  nota:
    'Tarikh cuti Islam (Aidilfitri, Aidiladha, Awal Muharam, Maulidur Rasul, Israk Mikraj) tertakluk kepada pengisytiharan rasmi Jawatankuasa Penyemak Anak Bulan. Tarikh cuti ganti negeri boleh berubah mengikut pengumuman kerajaan negeri.',
};
