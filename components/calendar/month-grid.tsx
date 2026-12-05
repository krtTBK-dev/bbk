'use client';

import { useMemo } from 'react';
import {
  BULAN_MS, HARI_PENDEK, type GridCell, buildMonthGrid, hijriMonthName,
} from '@/lib/calendar/grid';
import { holidaysOn } from '@/lib/calendar/holidays-my';
import { hijriEventsOn } from '@/lib/calendar/hijri';
import { coversDate } from '@/lib/calendar/events';
import type { CalendarEvent } from '@/lib/calendar/types';

export interface MonthGridProps {
  year: number;
  month: number;
  today: string;
  events: CalendarEvent[];
  selected: string;
  onSelect: (iso: string) => void;
  /** Papar butiran Hijri dalam setiap sel (paparan penuh). */
  showHijri?: boolean;
  /** Dipadatkan untuk widget. */
  compact?: boolean;
}

export function MonthGrid({
  year, month, today, events, selected, onSelect, showHijri = true, compact = false,
}: MonthGridProps) {
  const cells = useMemo(() => buildMonthGrid(year, month, today), [year, month, today]);

  // Kira bilangan aktiviti + cuti bagi setiap tarikh sekali sahaja.
  const peta = useMemo(() => {
    const m = new Map<string, { acara: number; cuti: number; ada: boolean }>();
    for (const c of cells) {
      const acara = events.filter((e) => e.status !== 'dibatalkan' && coversDate(e, c.iso)).length;
      const cuti = holidaysOn(c.iso).filter((h) => h.kind !== 'gantian').length;
      m.set(c.iso, { acara, cuti, ada: acara > 0 || cuti > 0 });
    }
    return m;
  }, [cells, events]);

  return (
    <div className={compact ? 'cal-grid cal-grid-compact' : 'cal-grid'}>
      <div className="cal-weekdays" role="row">
        {HARI_PENDEK.map((h, i) => (
          <div key={h} className={i >= 5 ? 'cal-weekday cal-weekend' : 'cal-weekday'} role="columnheader">
            {compact ? h.charAt(0) + h.slice(1, 3) : h}
          </div>
        ))}
      </div>
      <div className="cal-days" role="grid">
        {cells.map((cell) => (
          <DayCell
            key={cell.iso}
            cell={cell}
            info={peta.get(cell.iso)!}
            selected={cell.iso === selected}
            onSelect={onSelect}
            showHijri={showHijri}
            compact={compact}
          />
        ))}
      </div>
    </div>
  );
}

function DayCell({
  cell, info, selected, onSelect, showHijri, compact,
}: {
  cell: GridCell;
  info: { acara: number; cuti: number; ada: boolean };
  selected: boolean;
  onSelect: (iso: string) => void;
  showHijri: boolean;
  compact: boolean;
}) {
  const cuti = holidaysOn(cell.iso);
  const cutiUtama = cuti.find((h) => h.kind !== 'gantian');
  const acaraHijri = hijriEventsOn(cell.iso);

  const kelas = [
    'cal-day',
    cell.inMonth ? '' : 'cal-outside',
    cell.isToday ? 'cal-today' : '',
    cell.isWeekend ? 'cal-weekend-day' : '',
    cutiUtama ? 'cal-holiday' : '',
    selected ? 'cal-selected' : '',
  ].filter(Boolean).join(' ');

  const label = [
    `${cell.day} ${BULAN_MS[cell.month - 1]} ${cell.year}`,
    cell.inMonth ? '' : '(bulan lain)',
    cell.isToday ? '— hari ini' : '',
    cutiUtama ? `— cuti: ${cutiUtama.name}` : '',
    info.acara > 0 ? `— ${info.acara} aktiviti` : '',
  ].filter(Boolean).join(' ');

  return (
    <button
      type="button"
      className={kelas}
      onClick={() => onSelect(cell.iso)}
      aria-label={label}
      aria-pressed={selected}
      title={cutiUtama ? cutiUtama.name : undefined}
    >
      <span className="cal-day-top">
        <span className="cal-day-num">{cell.day}</span>
        {showHijri && (
          <span className="cal-day-hijri" title={`Takwim Hijri: ${cell.hijriDay} ${hijriMonthName(cell.hijriMonth)} ${cell.hijriYear}`}>
            {cell.hijriMonthStart ? hijriMonthName(cell.hijriMonth) : cell.hijriDay}
          </span>
        )}
      </span>

      {!compact && cutiUtama && <span className="cal-day-holiday">{cutiUtama.name}</span>}
      {!compact && acaraHijri.length > 0 && (
        <span className="cal-day-hijri-event">{acaraHijri[0].name}</span>
      )}

      {info.ada && (
        <span className="cal-day-markers">
          {info.acara > 0 && (
            <span className="cal-marker cal-marker-event">
              {info.acara > 1 ? info.acara : ''}
            </span>
          )}
          {info.cuti > 0 && <span className="cal-marker cal-marker-holiday" />}
        </span>
      )}
    </button>
  );
}
