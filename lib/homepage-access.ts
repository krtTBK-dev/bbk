'use client';

import type { HomepageSectionConfig, HomepageSectionId } from '@/lib/homepage-layout';

/**
 * KAWALAN AKSES MODUL HOMEPAGE VISUAL MANAGER
 * ===========================================
 * Nota kejujuran seni bina: sistem ini masih menggunakan peranan demo yang
 * disimpan dalam localStorage (`activeRole`). Semakan di bawah ialah kawalan
 * UI dan kawalan tindakan dalam klien — ia BUKAN keselamatan backend sebenar.
 * Sesiapa yang mengubah localStorage boleh menukar peranan. Bila backend
 * ditambah kelak, semakan yang sama mesti diulang di pelayan.
 *
 * Walaupun begitu, semakan TIDAK hanya menyembunyikan menu:
 *   1. Sidebar tidak memaparkan menu kepada reporter.
 *   2. `AdminShell` memaksa modul kembali ke 'my-desk' jika peranan bukan editor.
 *   3. Setiap tindakan tulis (susun, sembunyi, buang, simpan, terbit, pulih)
 *      melalui `guard(action)` yang menolak serta-merta jika peranan bukan
 *      editor — jadi walaupun fungsi dipanggil dari konsol, ia tidak menulis.
 */

export type HomepageAction =
  | 'read'
  | 'reorder'
  | 'toggle-visible'
  | 'remove'
  | 'restore-section'
  | 'edit-settings'
  | 'save-draft'
  | 'publish'
  | 'discard'
  | 'reset';

const EDITOR_ONLY: HomepageAction[] = [
  'reorder',
  'toggle-visible',
  'remove',
  'restore-section',
  'edit-settings',
  'save-draft',
  'publish',
  'discard',
  'reset',
];

export function roleCan(role: 'editor' | 'reporter', action: HomepageAction): boolean {
  if (role === 'editor') return true;
  /* Reporter: hanya boleh membaca senarai seksyen (tiada tulis). */
  return action === 'read' && !EDITOR_ONLY.includes(action);
}

export class HomepageAccessError extends Error {
  constructor(action: HomepageAction) {
    super(`Peranan semasa tidak dibenarkan melakukan tindakan "${action}". Modul ini hanya untuk EDITOR.`);
    this.name = 'HomepageAccessError';
  }
}

/**
 * Pintu tunggal untuk semua tindakan tulis.
 * `null`/undefined role dianggap bukan editor — gagal tertutup (fail closed).
 */
export function guard(role: 'editor' | 'reporter' | null | undefined, action: HomepageAction) {
  if (!role || !roleCan(role, action)) throw new HomepageAccessError(action);
}

/** Adakah peranan ini boleh membuka modul sama sekali? */
export function canOpenModule(role: 'editor' | 'reporter' | null | undefined): boolean {
  return role === 'editor';
}

/**
 * Semakan laluan: modul hanya sah untuk editor. Mengembalikan modul yang
 * selamat untuk peranan tersebut.
 */
export function resolveSafeModule<T extends string>(
  role: 'editor' | 'reporter' | null | undefined,
  requested: T,
  fallback: T,
): T {
  if (!canOpenModule(role) && requested === ('homepage' as unknown as T)) return fallback;
  return requested;
}

/* ------------------------------------------------------------------ */
/* Pengesahan tindakan yang memerlukan pengesahan editor               */
/* ------------------------------------------------------------------ */

/** Mesej pengesahan sebelum membuang seksyen daripada muka hadapan. */
export function removeSectionWarning(section: Pick<HomepageSectionConfig, 'id'>, label: string): string {
  return [
    `Buang “${label}” daripada muka hadapan?`,
    '',
    'Seksyen ini akan ditanggalkan daripada halaman utama sahaja.',
    'Artikel, gambar dan rekod asal TIDAK dipadam dan masih ada di arkib serta newsroom.',
    'Anda boleh menambahnya semula bila-bila masa melalui senarai komponen tersedia.',
  ].join('\n');
}

/** Mesej pengesahan sebelum memulihkan susunan asal. */
export function resetLayoutWarning(): string {
  return [
    'Pulihkan susun atur asal?',
    '',
    'Semua perubahan dalam draf akan dibuang dan susunan kilang dikembalikan.',
    'Muka hadapan awam TIDAK berubah sehingga anda menekan “Terbitkan Perubahan”.',
    'Artikel dan rekod tidak terjejas.',
  ].join('\n');
}

/** Mesej pengesahan sebelum membuang draf. */
export function discardDraftWarning(): string {
  return [
    'Batalkan perubahan dalam draf?',
    '',
    'Draf akan dikembalikan kepada susun atur yang sedang diterbitkan.',
    'Muka hadapan awam tidak terjejas.',
  ].join('\n');
}

export function sectionLabel(id: HomepageSectionId, sections: HomepageSectionConfig[], fallback: string): string {
  const found = sections.find((section) => section.id === id);
  return found?.title || fallback;
}
