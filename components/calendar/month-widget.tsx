'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { BULAN_MS, formatIsoPanjang, shiftMonth, todayIso } from '@/lib/calendar/grid';
import { HOLIDAY_SOURCE, holidaysForYear } from '@/lib/calendar/holidays-my';
import { useCalendarEvents } from '@/lib/calendar/use-calendar-events';
import { coversDate } from '@/lib/calendar/events';
import { MonthGrid } from './month-grid';

/**
 * WIDGET RINGKAS — bukan pengganti halaman penuh.
 * Ia menunjukkan satu bulan, menanda cuti & aktiviti, membenarkan navigasi
 * bulan, dan membuka halaman penuh pada tarikh yang diklik.
 */
export function MonthWidget({ judul = 'Kalendar Komuniti' }: { judul?: string }) {
  const hariIni = todayIso();
  const router = useRouter();
  const [tahun, setTahun] = useState(Number(hariIni.slice(0, 4)));
  const [bulan, setBulan] = useState(Number(hariIni.slice(5, 7)));
  const events = useCalendarEvents();


  const hariAda = useMemo(
    () => events.filter((e) => coversDate(e, hariIni)),
    [events, hariIni],
  );

  const gerak = (d: number) => {
    const s = shiftMonth(tahun, bulan, d);
    setTahun(s.year);
    setBulan(s.month);
  };

  /*
   * Cuti bulan yang sedang dipaparkan — data rasmi, bukan aktiviti.
   * Mengisi ruang ringkasan widget dengan maklumat berguna dan sebenar
   * (bukan ruang kosong) apabila tiada aktiviti akan datang direkodkan.
   */
  const cutiBulan = useMemo(() => {
    const awalan = `${tahun}-${String(bulan).padStart(2, '0')}`;
    return holidaysForYear(tahun)
      .filter((h) => h.date.startsWith(awalan) && h.kind !== 'gantian')
      .slice(0, 4);
  }, [tahun, bulan]);

  const terdekat = useMemo(() => {
    const akan = events
      .filter((e) => e.startDate >= hariIni && e.status !== 'dibatalkan')
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    return akan.slice(0, 2);
  }, [events, hariIni]);

  return (
    <section className="cal-widget" aria-label="Widget kalendar komuniti">
      <header className="cal-widget-head">
        <h3><CalendarDays size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />{judul}</h3>
        <div className="cal-widget-nav">
          <button type="button" onClick={() => gerak(-1)} aria-label="Bulan sebelumnya"><ChevronLeft size={14} /></button>
          <button type="button" onClick={() => gerak(1)} aria-label="Bulan seterusnya"><ChevronRight size={14} /></button>
        </div>
      </header>

      <div className="cal-widget-body">
        <p className="cal-widget-month">{BULAN_MS[bulan - 1]} {tahun}</p>
        <MonthGrid
          year={tahun}
          month={bulan}
          today={hariIni}
          events={events}
          selected={hariIni}
          onSelect={(iso) => router.push(`/kalendar?tarikh=${iso}`)}
          showHijri={false}
          compact
        />

        {hariAda.length > 0 && (
          <p className="cal-widget-today">
            <strong>Hari ini:</strong> {hariAda.length} aktiviti direkodkan.
          </p>
        )}

        {terdekat.length > 0 ? (
          <ul className="cal-widget-next">
            {terdekat.map((e) => (
              <li key={e.id}>
                <Link href={`/kalendar?tarikh=${e.startDate}`}>
                  <span className="tgl">{Number(e.startDate.slice(8, 10))}/{Number(e.startDate.slice(5, 7))}</span>
                  <span className="nama">{e.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="cal-widget-empty">Tiada aktiviti akan datang direkodkan.</p>
        )}

        {cutiBulan.length > 0 && (
          <div className="cal-widget-holidays">
            <span className="cal-widget-hol-title">Cuti bulan ini</span>
            {cutiBulan.map((h) => (
              <span key={`${h.date}-${h.name}`} className="cal-widget-hol-row">
                <b>{Number(h.date.slice(8, 10))}/{Number(h.date.slice(5, 7))}</b>
                {h.name}
              </span>
            ))}
          </div>
        )}

        <p className="cal-widget-src">Cuti: {HOLIDAY_SOURCE.negeri} & persekutuan ({HOLIDAY_SOURCE.liputan}).</p>
      </div>

      <div className="cal-widget-foot">
        <Link href="/kalendar">Lihat Kalendar Penuh →</Link>
      </div>
    </section>
  );
}
