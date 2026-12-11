'use client';

import { useEffect, useMemo, useState } from 'react';
import { useNewsroom } from '@/context/newsroom';
import { articleToEvent } from './events';
import { seedCalendarEvents } from './seed-events';
import type { CalendarEvent } from './types';

type PublicCalendarRow = {
  id: string;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string | null;
  location: string;
  category: string;
};

function publicEntry(row: PublicCalendarRow): CalendarEvent | null {
  const startDate = typeof row.starts_at === 'string' ? row.starts_at.slice(0,10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const endDate = row.ends_at ? row.ends_at.slice(0,10) : undefined;
  const parsed = new Date(row.starts_at);
  return {
    id: `bbk-event-${row.id}`,
    title: row.title,
    description: row.description || '',
    startDate,
    endDate: endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : undefined,
    startTime: Number.isFinite(parsed.getTime()) ? parsed.toISOString().slice(11,16) : undefined,
    location: row.location || undefined,
    category: row.category,
    status: startDate < new Date().toISOString().slice(0,10) ? 'selesai' : 'akan-datang',
    dateKind: 'kejadian',
    source: 'seed',
    createdAt: row.starts_at,
    updatedAt: row.starts_at,
  };
}

/** Artikel diterbitkan dan acara yang diluluskan dalam Kalendar Komuniti disatukan untuk pembaca. */
export function useCalendarEvents(): CalendarEvent[] {
  const { publishedArticles } = useNewsroom();
  const [curated, setCurated] = useState<CalendarEvent[]>([]);
  useEffect(() => {
    let active = true;
    fetch('/api/public/calendar', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Kalendar awam tidak tersedia.');
        return response.json() as Promise<{ events?: PublicCalendarRow[] }>;
      })
      .then((payload) => {
        if (active) setCurated((payload.events ?? []).map(publicEntry).filter((event): event is CalendarEvent => Boolean(event)));
      })
      .catch(() => { if (active) setCurated([]); });
    return () => { active = false; };
  }, []);

  return useMemo(() => {
    const articleEvents = publishedArticles
      .map(articleToEvent)
      .filter((event): event is CalendarEvent => Boolean(event));
    const articleEventIds = new Set(articleEvents.map((event) => event.articleId).filter(Boolean));
    const retainedSeeds = seedCalendarEvents.filter((event) => !event.articleId || !articleEventIds.has(event.articleId));
    const curatedIds = new Set(curated.map((event) => event.id));
    return [...retainedSeeds.filter((event) => !curatedIds.has(event.id)), ...curated, ...articleEvents];
  }, [publishedArticles, curated]);
}
