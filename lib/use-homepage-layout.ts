'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  HOMEPAGE_LAYOUT_EVENT,
  META_BY_ID,
  createDefaultSections,
  defaultStore,
  readLayoutStore,
  sectionOf,
  type HomepageLayoutStore,
  type HomepageSectionConfig,
  type HomepageSectionId,
  type HomepageZone,
} from '@/lib/homepage-layout';

/**
 * useHomepageLayout
 * -----------------
 * Membaca susun atur yang DITERBITKAN sahaja.
 *
 * Penting: draf editor TIDAK pernah dibaca di sini. Itulah sebabnya butang
 * "Simpan Draf" tidak mengubah muka hadapan awam — pengunjung hanya nampak
 * perubahan selepas "Terbitkan Perubahan".
 *
 * Satu peristiwa global (`bbk-homepage-layout-change`) digunakan supaya muka
 * hadapan dikemas kini serta-merta selepas editor menerbitkan, tanpa perlu
 * memuat semula halaman.
 */
export function useHomepageLayout() {
  const [store, setStore] = useState<HomepageLayoutStore>(defaultStore);
  const [ready, setReady] = useState(false);

  const reload = useCallback(() => setStore(readLayoutStore()), []);

  useEffect(() => {
    reload();
    setReady(true);
    const onChange = () => reload();
    window.addEventListener(HOMEPAGE_LAYOUT_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(HOMEPAGE_LAYOUT_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [reload]);

  const fallbackSections = useMemo(createDefaultSections, []);

  /**
   * Sebelum hidrasi, susunan asal digunakan supaya HTML pelayan dan klien
   * sepadan (tiada ralat hidrasi). Selepas hidrasi, susunan terbit digunakan.
   */
  const sections = ready ? store.published.sections : fallbackSections;

  const get = useCallback(
    (id: HomepageSectionId): HomepageSectionConfig | undefined => sectionOf(sections, id),
    [sections],
  );

  const shows = useCallback(
    (id: HomepageSectionId) => {
      const section = sectionOf(sections, id);
      return Boolean(section && !section.removed && section.visible);
    },
    [sections],
  );

  /** Susunan id bagi satu zon, mengikut susunan yang DITERBITKAN. */
  const order = useCallback(
    (zone: HomepageZone): HomepageSectionId[] =>
      sections.filter((section) => META_BY_ID[section.id]?.zone === zone).map((section) => section.id),
    [sections],
  );

  const titleOf = useCallback(
    (id: HomepageSectionId, fallback: string) => sectionOf(sections, id)?.title || fallback,
    [sections],
  );
  const subtitleOf = useCallback(
    (id: HomepageSectionId, fallback: string) => sectionOf(sections, id)?.subtitle || fallback,
    [sections],
  );
  const limitOf = useCallback(
    (id: HomepageSectionId, fallback: number) => sectionOf(sections, id)?.limit ?? fallback,
    [sections],
  );

  return {
    ready,
    sections,
    publishedAt: store.published.publishedAt,
    get,
    shows,
    order,
    titleOf,
    subtitleOf,
    limitOf,
  };
}
