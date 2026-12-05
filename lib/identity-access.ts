'use client';

/**
 * KAWALAN AKSES — PENGURUS HEADER & IDENTITI LAMAN
 * ===============================================
 * Nota kejujuran: peranan masih demo localStorage (`activeRole`). Semakan di
 * bawah ialah kawalan UI + kawalan tindakan dalam klien. Ia BUKAN keselamatan
 * backend sebenar — sesiapa yang mengubah localStorage boleh menukar peranan.
 * Bila backend ditambah, semakan yang sama MESTI diulang di pelayan.
 *
 * Semakan dibuat tiga lapis:
 *   1. Menu tidak dirender untuk wartawan.
 *   2. AdminShell memaksa modul keluar jika peranan bukan editor.
 *   3. Setiap tindakan tulis melalui `guardIdentity()`.
 */

export type IdentityAction =
  | 'read'
  | 'upload-logo'
  | 'upload-banner'
  | 'edit-style'
  | 'save-draft'
  | 'publish'
  | 'reset';

const EDITOR_ONLY: IdentityAction[] = [
  'upload-logo', 'upload-banner', 'edit-style', 'save-draft', 'publish', 'reset',
];

export function roleCanIdentity(role: 'editor' | 'reporter', action: IdentityAction): boolean {
  if (role === 'editor') return true;
  return action === 'read' && !EDITOR_ONLY.includes(action);
}

export class IdentityAccessError extends Error {
  constructor(action: IdentityAction) {
    super(`Peranan semasa tidak dibenarkan melakukan "${action}". Modul ini hanya untuk KETUA EDITOR.`);
    this.name = 'IdentityAccessError';
  }
}

/** Gagal tertutup: peranan tidak diketahui dianggap bukan editor. */
export function guardIdentity(role: 'editor' | 'reporter' | null | undefined, action: IdentityAction) {
  if (!role || !roleCanIdentity(role, action)) throw new IdentityAccessError(action);
}

export function canOpenIdentityModule(role: 'editor' | 'reporter' | null | undefined): boolean {
  return role === 'editor';
}

export function publishIdentityWarning(): string {
  return [
    'Terbitkan perubahan header?',
    '',
    'Perubahan logo, banner, tulisan masthead dan slogan akan serta-merta',
    'dilihat oleh SEMUA pembaca portal.',
    '',
    'Bar hijau paling atas, navigasi kategori bergerak, footer dan halaman',
    'lain TIDAK terjejas.',
  ].join('\n');
}

export function resetIdentityWarning(): string {
  return [
    'Pulihkan tetapan header asal?',
    '',
    'Logo rasmi, banner asal, saiz tulisan dan slogan akan dikembalikan',
    'kepada nilai lalai projek. Perubahan ini masuk ke DRAF sahaja.',
    'Pembaca tidak melihat apa-apa sehingga anda menerbitkannya.',
  ].join('\n');
}
