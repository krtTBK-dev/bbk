'use client';

import { useEffect, useState } from 'react';
import type { Article } from '@/lib/types';
import type { CalendarEvent } from './types';
import { articleToEvent } from './events';

/**
 * Kalendar awam hanya mengambil artikel yang diterbitkan daripada API editorial.
 * Jangan baca kunci kalendar/newsroom lama dari localStorage: ia bersifat
 * peranti dan pernah mengandungi acara atau artikel prototaip.
 */
export function useCalendarEvents(): CalendarEvent[] {
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch('/api/editorial/articles', { cache: 'no-store' });
        if (!response.ok) throw new Error('Kalendar editorial tidak tersedia.');
        const { articles } = await response.json() as { articles: Article[] };
        if (cancelled) return;
        setEvents((articles ?? []).map(articleToEvent).filter((event): event is CalendarEvent => Boolean(event)));
      } catch {
        if (!cancelled) setEvents([]);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  return events;
}
