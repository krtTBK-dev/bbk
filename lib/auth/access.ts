/**
 * PERANAN & HAD AKSES (Pusingan 52)
 * =================================
 * PENTING — BACA SEBELUM MENGGUNAKAN MODUL INI:
 *
 * Semua semakan di sini berlaku di PELAYAR. Ia mengawal apa yang DIPAPARKAN,
 * bukan apa yang DIBENARKAN oleh pelayan. Sesiapa yang membuka DevTools boleh
 * mengubah `localStorage` dan menukar peranan. Ini BUKAN keselamatan.
 *
 * Keselamatan sebenar memerlukan:
 *   1. Supabase Auth mengesahkan identiti (JWT).
 *   2. Peranan dibaca daripada jadual `profiles` yang dikawal server.
 *   3. Row Level Security menyekat baca/tulis mengikut `auth.uid()`.
 *   4. Setiap tindakan sensitif disahkan semula oleh fungsi server.
 *   5. Tiada akses boleh diperoleh dengan menukar localStorage atau URL.
 *
 * Senarai semak itu BELUM dilaksanakan. Modul ini ialah prototaip UI/UX.
 */

import type { UserRole } from './types';

/** Modul yang boleh dibuka oleh setiap peranan. */
export const ROLE_MODULES: Record<UserRole, readonly string[]> = {
  'ketua-editor': [
    'overview',
    'assignments',
    'my-desk',
    'review',
    'homepage',
    'identity',
    'kalendar',
    'publications',
    'media',
    'analytics',
    'announcements',
    'inbox',
    'users',
    'settings',
  ],
  wartawan: ['my-desk', 'media'],
};

export function canAccessModule(role: UserRole, module: string): boolean {
  return ROLE_MODULES[role].includes(module);
}

/** Tindakan pentadbiran — Ketua Editor sahaja. */
export const EDITOR_ONLY_ACTIONS = [
  'tambah wartawan',
  'sunting wartawan',
  'nyahaktif wartawan',
  'buang wartawan',
  'tukar peranan',
  'terbit artikel',
  'lulus artikel',
  'ubah homepage',
  'ubah header',
  'ubah tetapan',
] as const;

export function canManageUsers(role: UserRole): boolean {
  return role === 'ketua-editor';
}

/**
 * Penjelasan terbuka tentang had prototaip — dipaparkan dalam UI supaya
 * tiada sesiapa menyangka ini sistem keselamatan sebenar.
 */
export const AUTH_LIMITS = {
  ringkas:
    'Login ini pratonton UI. Tiada pengesahan identiti sebenar dan tiada kata laluan disimpan.',
  penuh: [
    'Tiada kata laluan disimpan — tidak dalam localStorage, tidak dalam fail, tidak dalam kod.',
    'Tiada pengesahan identiti: sistem tidak mengesahkan siapa anda.',
    'Kawalan peranan berlaku di pelayar sahaja dan boleh diubah melalui DevTools.',
    'Tiada penghalaan URL yang selamat: menaip /admin terus tidak disekat oleh pelayan.',
    'Kata laluan demo (jika dipaparkan) hanyalah untuk mencuba aliran UI — BUKAN kelayakan keselamatan.',
    'Pengguna awam tidak boleh mencipta akaun sendiri; akaun hanya dicipta oleh Ketua Editor (prototaip).',
  ],
  supabase: [
    'Supabase Auth mengesahkan identiti dan mengeluarkan JWT.',
    'Jadual `profiles` menyimpan peranan; RLS menyekat tulisan kepada Ketua Editor sahaja.',
    'Fungsi server (Edge Function) mengesahkan setiap tindakan pentadbiran.',
    'Tiada akaun boleh naik taraf peranan sendiri — dikawal polisi RLS.',
    'Audit log ditulis oleh pelayan, bukan pelayar.',
  ],
} as const;
