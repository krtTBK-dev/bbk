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

/** Muka hadapan membaca konfigurasi yang diterbitkan dari backend. */
export function useHomepageLayout() {
  const [sections, setSections] = useState<HomepageSectionConfig[]>(() => createDefaultSections());
  const [ready, setReady] = useState(false);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch('/api/editorial/homepage-layout', { cache: 'no-store' });
        if (!response.ok) throw new Error('Susun atur muka hadapan tidak dapat dimuatkan.');
        const payload = await response.json() as { sections?: HomepageSectionConfig[] | null; updatedAt?: string | null };
        const defaults = createDefaultSections();
        if (Array.isArray(payload.sections)
            && payload.sections.length === defaults.length
            && payload.sections.every((section) => META_BY_ID[section.id] && typeof section.visible === 'boolean' && typeof section.removed === 'boolean')) {
          if (!cancelled) setSections(payload.sections);
        }
        if (!cancelled) setPublishedAt(payload.updatedAt ?? null);
      } catch {
        // Keep the official default layout when the public layout endpoint is unavailable.
      } finally {
        if (!cancelled) setReady(true);
      }
    }
    void load();
    return () => { cancelled = true; };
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

  return { ready, sections, publishedAt, get, shows, order, titleOf, subtitleOf, limitOf };
}
