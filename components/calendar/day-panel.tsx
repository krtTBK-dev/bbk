'use client';

import Link from 'next/link';
import { CalendarDays, Clock, MapPin, ExternalLink, Info, Users } from 'lucide-react';
import { formatIsoPanjang } from '@/lib/calendar/grid';
import { hijriEventsOn, hijriLabel, isHijriVerified, toHijri } from '@/lib/calendar/hijri';
import { holidaysOn } from '@/lib/calendar/holidays-my';
import { coversDate } from '@/lib/calendar/events';
import { DATE_KIND_LABEL, STATUS_LABEL, type CalendarEvent } from '@/lib/calendar/types';
import { categories as defaultCategories, initialBureaus } from '@/lib/data';
import { useNewsroom } from '@/context/newsroom';
import type { NewsCategory } from '@/lib/types';

export function namaKategori(slug: string, categoryList: NewsCategory[] = defaultCategories): string {
  return categoryList.find((c) => c.slug === slug)?.name ?? slug;
}

export function namaBiro(id?: string): string {
  if (!id) return 'Tiada biro';
  return initialBureaus.find((b) => b.id === id)?.name ?? id;
}

export function DayPanel({ iso, events }: { iso: string; events: CalendarEvent[] }) {
  const { categories } = useNewsroom();
  const cuti = holidaysOn(iso);
  const hijri = toHijri(iso);
  const peristiwa = hijriEventsOn(iso);
  const padaHari = events.filter((e) => coversDate(e, iso));

  return (
    <div className="cal-daypanel">
      <div className="cal-daypanel-head">
        <div>
          <h3>{formatIsoPanjang(iso)}</h3>
          <p className="cal-daypanel-hijri">
            {hijriLabel(hijri)}
            {!isHijriVerified(iso) && <span className="cal-est"> (anggaran)</span>}
          </p>
        </div>
        <span className="cal-daypanel-count">{padaHari.length} aktiviti</span>
      </div>

      {cuti.length > 0 && (
        <div className="cal-daypanel-holidays">
          {cuti.map((h) => (
            <div key={`${h.date}-${h.name}`} className={`cal-holiday-tag ${h.kind === 'gantian' ? 'gantian' : ''}`}>
              <span className="cal-holiday-dot" />
              <div>
                <strong>{h.name}</strong>
                <small>
                  Cuti {h.scope === 'persekutuan' ? 'persekutuan' : 'negeri'} · {h.states.join(', ')}
                  {h.kind === 'gantian' && ' · cuti ganti'}
                </small>
              </div>
            </div>
          ))}
        </div>
      )}

      {peristiwa.length > 0 && (
        <div className="cal-hijri-event-tag">
          <Info size={14} />
          <div>
            <strong>{peristiwa.map((p) => p.name).join(' · ')}</strong>
            <small>{peristiwa.map((p) => p.note).join(' · ')} — takwim Hijri pengiraan</small>
          </div>
        </div>
      )}

      {padaHari.length === 0 ? (
        <div className="cal-empty-day">
          <CalendarDays size={26} />
          <p>Tiada aktiviti komuniti direkodkan pada tarikh ini.</p>
          <small>Tarikh cuti umum dan peristiwa Hijri tetap dipaparkan di atas.</small>
        </div>
      ) : (
        <ul className="cal-event-list">
          {padaHari.map((e) => (
            <li key={e.id} className={`cal-event-item status-${e.status}`}>
              <div className="cal-event-top">
                <span className="cal-event-cat">{namaKategori(e.category, categories)}</span>
                <span className={`cal-status cal-status-${e.status}`}>{STATUS_LABEL[e.status]}</span>
              </div>
              <h4>{e.title}</h4>
              {e.description && <p className="cal-event-desc">{e.description}</p>}

              <div className="cal-event-meta">
                {(e.startTime || e.endTime) && (
                  <span><Clock size={13} /> {[e.startTime, e.endTime].filter(Boolean).join(' – ')}</span>
                )}
                {e.location && <span><MapPin size={13} /> {e.location}</span>}
                {e.bureauId && <span><Users size={13} /> {namaBiro(e.bureauId)}</span>}
                {e.endDate && e.endDate !== e.startDate && (
                  <span><CalendarDays size={13} /> {formatIsoPanjang(e.startDate)} – {formatIsoPanjang(e.endDate)}</span>
                )}
              </div>

              <div className="cal-event-foot">
                <span className="cal-datekind">{DATE_KIND_LABEL[e.dateKind]}</span>
                {e.articleSlug && (
                  <Link href={`/berita/${e.articleSlug}`} className="cal-event-link">
                    Baca laporan asal <ExternalLink size={13} />
                  </Link>
                )}
                {!e.articleSlug && e.registrationUrl && (
                  <a href={e.registrationUrl} target="_blank" rel="noreferrer" className="cal-event-link">
                    Maklumat lanjut <ExternalLink size={13} />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
