'use client';

import { useEffect, useState } from 'react';
import {
  META_BY_ID,
  createDefaultSections,
  sectionOf,
  type HomepageSectionConfig,
  type HomepageSectionId,
  type HomepageZone,
} from '@/lib/homepage-layout';

/** Pembaca hanya menggunakan konfigurasi yang telah diterbitkan Ketua Editor. */
export function useHomepageLayout() {
  const [sections, setSections] = useState<HomepageSectionConfig[]>(createDefaultSections);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/public/homepage-layout', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Susun atur muka hadapan tidak tersedia.');
        return response.json() as Promise<{ layout?: { sections?: HomepageSectionConfig[] } }>;
      })
      .then((payload) => {
        if (!active) return;
        const saved = payload.layout?.sections;
        if (Array.isArray(saved) && saved.length > 0) {
          const allowed = new Set(Object.keys(META_BY_ID));
          const valid = saved.filter((item) => item && allowed.has(item.id)
            && typeof item.visible === 'boolean' && typeof item.removed === 'boolean');
          if (valid.length > 0) setSections(valid);
        }
      })
      .catch(() => {
        // Portal kekal menggunakan susun atur lalai apabila backend tidak dapat dicapai.
      })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const get = (id: HomepageSectionId): HomepageSectionConfig | undefined => sectionOf(sections, id);
  const shows = (id: HomepageSectionId) => {
    const section = get(id);
    return Boolean(section && !section.removed && section.visible);
  };
  const order = (zone: HomepageZone): HomepageSectionId[] =>
    sections.filter((section) => META_BY_ID[section.id]?.zone === zone).map((section) => section.id);
  const titleOf = (id: HomepageSectionId, fallback: string) => get(id)?.title || fallback;
  const subtitleOf = (id: HomepageSectionId, fallback: string) => get(id)?.subtitle || fallback;
  const limitOf = (id: HomepageSectionId, fallback: number) => get(id)?.limit ?? fallback;

  return { ready, sections, publishedAt: null, get, shows, order, titleOf, subtitleOf, limitOf };
}
