'use client';

import { useMemo } from 'react';
import {
  META_BY_ID,
  createDefaultSections,
  sectionOf,
  type HomepageSectionConfig,
  type HomepageSectionId,
  type HomepageZone,
} from '@/lib/homepage-layout';

/** Muka hadapan menggunakan susun atur lalai rasmi; draf pelayar lama diabaikan. */
export function useHomepageLayout() {
  const sections = useMemo(() => createDefaultSections(), []);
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

  return {
    ready: true,
    sections,
    publishedAt: null,
    get,
    shows,
    order,
    titleOf,
    subtitleOf,
    limitOf,
  };
}
