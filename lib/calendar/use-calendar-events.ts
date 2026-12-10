'use client';

import { useMemo } from 'react';
import { useNewsroom } from '@/context/newsroom';
import { articleToEvent } from './events';
import { seedCalendarEvents } from './seed-events';
import type { CalendarEvent } from './types';

/**
 * Calendar articles follow the verified Supabase newsroom feed, while
 * explicitly curated public calendar entries remain available. It never reads
 * old device-local calendar data.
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
