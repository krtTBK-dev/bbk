'use client';

import { useMemo } from 'react';
import { useNewsroom } from '@/context/newsroom';
import { articleToEvent } from './events';
import { seedCalendarEvents } from './seed-events';
import type { CalendarEvent } from './types';

/**
 * Calendar entries are derived from the checked-in public article snapshot
 * and curated public calendar entries. No database or device-local data is read.
 */
export function useCalendarEvents(): CalendarEvent[] {
  const { publishedArticles } = useNewsroom();
  return useMemo(() => {
    const articleEvents = publishedArticles
      .map(articleToEvent)
      .filter((event): event is CalendarEvent => Boolean(event));
    const articleEventIds = new Set(articleEvents.map((event) => event.articleId).filter(Boolean));
    const retainedSeeds = seedCalendarEvents.filter((event) => !event.articleId || !articleEventIds.has(event.articleId));
    return [...retainedSeeds, ...articleEvents];
  }, [publishedArticles]);
}
