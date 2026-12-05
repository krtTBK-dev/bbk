'use client';

import { useMemo } from 'react';
import { useNewsroom } from '@/context/newsroom';
import { articleToEvent } from './events';
import { seedCalendarEvents } from './seed-events';
import type { CalendarEvent } from './types';

/**
 * The public calendar follows the same source decision as the newsroom:
 * the verified Supabase feed when it is available, otherwise the read-only
 * public snapshot and preserves explicitly curated public calendar entries.
 * It never reads old device-local calendar data.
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
