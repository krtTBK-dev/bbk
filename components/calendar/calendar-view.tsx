'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarDays, ChevronLeft, ChevronRight, Filter, ListOrdered, Grid3x3, Info,
} from 'lucide-react';
import {
  BULAN_MS, formatIsoPanjang, monthKey, parseMonthKey, shiftMonth, todayIso,
} from '@/lib/calendar/grid';
import { HOLIDAY_SOURCE, hasHolidayData, holidaysForYear } from '@/lib/calendar/holidays-my';
import { useCalendarEvents } from '@/lib/calendar/use-calendar-events';
import { initialBureaus } from '@/lib/data';
import { useNewsroom } from '@/context/newsroom';
import { MonthGrid } from './month-grid';
import { DayPanel, namaBiro, namaKategori } from './day-panel';

type Paparan = 'bulanan' | 'agenda';

export function CalendarView({ initialIso }: { initialIso?: string }) {
  const { categories: allCategories } = useNewsroom();
  const categories = allCategories.filter((category) => category.active !== false);
  const hariIni = todayIso();
  const mula = initialIso ?? hariIni;
  const [tahun, setTahun] = useState(Number(mula.slice(0, 4)));
  const [bulan, setBulan] = useState(Number(mula.slice(5, 7)));
  const [pilihan, setPilihan] = useState(mula);
  const [paparan, setPaparan] = useState<Paparan>('bulanan');
  // Rekod (editor + artikel) melalui useSyncExternalStore supaya hidrasi
  // selamat: pelayan menyiarkan senarai kosong, pelayar memaparkan data
  // sebenar dan React menjamin render semula.
  const semua = useCalendarEvents();

  // Penapis agenda
  const [kategori, setKategori] = useState('semua');
  const [biro, setBiro] = useState('semua');
  const [bulanTapis, setBulanTapis] = useState('semua');
  const [status, setStatus] = useState<'semua' | 'akan-datang' | 'selesai' | 'cuti'>('semua');

  const pergi = (delta: number) => {
    const s = shiftMonth(tahun, bulan, delta);
    setTahun(s.year);
    setBulan(s.month);
  };

  const keHariIni = () => {
    const t = todayIso();
    setTahun(Number(t.slice(0, 4)));
    setBulan(Number(t.slice(5, 7)));
    setPilihan(t);
  };

  const tukarBulanTahun = (key: string) => {
    const { year, month } = parseMonthKey(key);
    setTahun(year);
    setBulan(month);
  };

  /* ---------------- Agenda ---------------- */
  const agenda = useMemo(() => {
    let senarai = [...semua];
    if (kategori !== 'semua') senarai = senarai.filter((e) => e.category === kategori);
    if (biro !== 'semua') senarai = senarai.filter((e) => e.bureauId === biro);
    if (bulanTapis !== 'semua') senarai = senarai.filter((e) => e.startDate.slice(0, 7) === bulanTapis);
    if (status === 'akan-datang') senarai = senarai.filter((e) => e.startDate >= hariIni && e.status !== 'dibatalkan');
    if (status === 'selesai') senarai = senarai.filter((e) => e.startDate < hariIni || e.status === 'selesai');
    return senarai.sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [semua, kategori, biro, bulanTapis, status, hariIni]);

  /**
   * Senarai cuti dalam agenda: cuti diambil daripada data rasmi, bukan
   * direka. Penapis kategori/biro tidak terpakai kerana cuti bukan aktiviti.
   */
  const cutiAgenda = useMemo(() => {
    if (status === 'akan-datang') {
      return holidaysForYear(tahun).filter((h) => h.date >= hariIni);
    }
    if (status === 'selesai') {
      return holidaysForYear(tahun).filter((h) => h.date < hariIni);
    }
    return holidaysForYear(tahun);
  }, [status, tahun, hariIni]);

  const tahunTersedia = useMemo(() => {
    const set = new Set<number>();
    for (const e of semua) set.add(Number(e.startDate.slice(0, 4)));
    set.add(tahun);
    set.add(Number(hariIni.slice(0, 4)));
    return [...set].sort();
  }, [semua, tahun, hariIni]);

  /**
   * Semua 12 bulan bagi tahun yang sedang dipaparkan — bukan hanya bulan
   * yang mempunyai acara. Kalau hanya bulan beracara disenaraikan, editor
   * tidak boleh melayari bulan kosong yang mungkin mengandungi cuti umum.
   */
  const bulanTersedia = useMemo(
    () => Array.from({ length: 12 }, (_, i) => monthKey(tahun, i + 1)),
    [tahun],
  );


  return (
    <div className="cal-page">
      {/* ---------- Kepala halaman ---------- */}
      <header className="cal-hero">
        <div className="cal-hero-bg" aria-hidden="true" />
        <div className="container cal-hero-inner">
          <div className="cal-hero-text">
            <span className="cal-kicker">Kalendar</span>
            <h1>Kalendar Komuniti BBK</h1>
            <p>
              Aktiviti, mesyuarat KRT dan laporan BBK dalam satu takwim.
              Termasuk cuti persekutuan dan Negeri Sembilan.
            </p>
          </div>
          <div className="cal-hero-legend" aria-label="Petunjuk">
            <span className="cal-legend-item"><i className="lg-event" /> Aktiviti</span>
            <span className="cal-legend-item"><i className="lg-holiday" /> Cuti umum</span>
            <span className="cal-legend-item"><i className="lg-today" /> Hari ini</span>
          </div>
        </div>
      </header>

      <div className="container cal-body" id="kalendar-mula">
        {/* ---------- Kawalan ---------- */}
        <div className="cal-toolbar">
          <div className="cal-toolbar-left">
            <button type="button" className="cal-nav" onClick={() => pergi(-1)} aria-label="Bulan sebelumnya">
              <ChevronLeft size={18} />
            </button>
            <div className="cal-title">
              <h2>{BULAN_MS[bulan - 1]} {tahun}</h2>
              <small>{formatIsoPanjang(`${tahun}-${String(bulan).padStart(2, '0')}-01`)} — hujung bulan</small>
            </div>
            <button type="button" className="cal-nav" onClick={() => pergi(1)} aria-label="Bulan seterusnya">
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="cal-toolbar-right">
            <label className="cal-select">
              <span>Bulan</span>
              <select value={monthKey(tahun, bulan)} onChange={(e) => tukarBulanTahun(e.target.value)}>
                {bulanTersedia.map((k) => {
                  const { year, month } = parseMonthKey(k);
                  return <option key={k} value={k}>{BULAN_MS[month - 1]} {year}</option>;
                })}
              </select>
            </label>
            <label className="cal-select">
              <span>Tahun</span>
              <select
                value={tahun}
                onChange={(e) => setTahun(Number(e.target.value))}
              >
                {tahunTersedia.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <button type="button" className="cal-todaybtn" onClick={keHariIni}>Hari Ini</button>
            <div className="cal-viewtoggle" role="group" aria-label="Pilihan paparan">
              <button
                type="button"
                className={paparan === 'bulanan' ? 'aktif' : ''}
                onClick={() => setPaparan('bulanan')}
                aria-pressed={paparan === 'bulanan'}
              >
                <Grid3x3 size={15} /> Bulanan
              </button>
              <button
                type="button"
                className={paparan === 'agenda' ? 'aktif' : ''}
                onClick={() => setPaparan('agenda')}
                aria-pressed={paparan === 'agenda'}
              >
                <ListOrdered size={15} /> Agenda
              </button>
            </div>
          </div>
        </div>

        {!hasHolidayData(tahun) && (
          <div className="cal-notice">
            <Info size={16} />
            <p>
              Senarai cuti umum bagi tahun <strong>{tahun}</strong> belum dimasukkan ke dalam pangkalan
              data kalendar. Tarikh cuti tidak diteka — sila rujuk pengumuman rasmi sehingga senarai
              dikemas kini.
            </p>
          </div>
        )}

        {/* ---------- Paparan bulanan ---------- */}
        {paparan === 'bulanan' && (
          <div className="cal-month-layout">
            <div className="cal-month-main">
              <MonthGrid
                year={tahun}
                month={bulan}
                today={hariIni}
                events={semua}
                selected={pilihan}
                onSelect={setPilihan}
              />
              <p className="cal-hijri-note">
                Tarikh kecil pada setiap sel ialah takwim Hijri (pengiraan berjangkar pada tarikh
                rasmi Malaysia). Tarikh rasmi akhir bergantung pada pengisytiharan anak bulan.
              </p>
            </div>
            <aside className="cal-month-side">
              <DayPanel iso={pilihan} events={semua} />
            </aside>
          </div>
        )}

        {/* ---------- Paparan agenda ---------- */}
        {paparan === 'agenda' && (
          <div className="cal-agenda">
            <div className="cal-filters">
              <div className="cal-filters-head"><Filter size={15} /> <strong>Penapis</strong></div>
              <label className="cal-select">
                <span>Kategori</span>
                <select value={kategori} onChange={(e) => setKategori(e.target.value)}>
                  <option value="semua">Semua kategori</option>
                  {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
                </select>
              </label>
              <label className="cal-select">
                <span>Biro</span>
                <select value={biro} onChange={(e) => setBiro(e.target.value)}>
                  <option value="semua">Semua biro</option>
                  {initialBureaus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
              <label className="cal-select">
                <span>Bulan & tahun</span>
                <select value={bulanTapis} onChange={(e) => setBulanTapis(e.target.value)}>
                  <option value="semua">Semua bulan</option>
                  {bulanTersedia.map((k) => {
                    const { year, month } = parseMonthKey(k);
                    return <option key={k} value={k}>{BULAN_MS[month - 1]} {year}</option>;
                  })}
                </select>
              </label>
              <label className="cal-select">
                <span>Status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                  <option value="semua">Semua</option>
                  <option value="akan-datang">Akan datang</option>
                  <option value="selesai">Telah berlangsung</option>
                  <option value="cuti">Cuti umum</option>
                </select>
              </label>
              <button
                type="button"
                className="button hpm-btn-outline"
                onClick={() => { setKategori('semua'); setBiro('semua'); setBulanTapis('semua'); setStatus('semua'); }}
              >
                Set semula penapis
              </button>
            </div>

            <div className="cal-agenda-list">
              {status !== 'cuti' && agenda.length === 0 && (
                <div className="cal-empty-day"><CalendarDays size={26} /><p>Tiada aktiviti memenuhi penapis ini.</p></div>
              )}
              {status !== 'cuti' && agenda.map((e) => (
                <article key={e.id} className={`cal-agenda-item status-${e.status}`}>
                  <div className="cal-agenda-date">
                    <span className="d">{Number(e.startDate.slice(8, 10))}</span>
                    <span className="m">{BULAN_MS[Number(e.startDate.slice(5, 7)) - 1].slice(0, 3)}</span>
                    <span className="y">{e.startDate.slice(0, 4)}</span>
                  </div>
                  <div className="cal-agenda-body">
                    <div className="cal-agenda-tags">
                      <span className="cal-event-cat">{namaKategori(e.category, categories)}</span>
                      {e.bureauId && <span className="cal-biro-tag">{namaBiro(e.bureauId)}</span>}
                      <span className={`cal-status cal-status-${e.status}`}>
                        {e.status === 'akan-datang' ? 'Akan Datang'
                          : e.status === 'selesai' ? 'Selesai'
                          : e.status === 'berlangsung' ? 'Berlangsung'
                          : e.status === 'ditunda' ? 'Ditunda' : 'Dibatalkan'}
                      </span>
                    </div>
                    <h3>{e.title}</h3>
                    <p>{e.description}</p>
                    <div className="cal-agenda-meta">
                      <span>{formatIsoPanjang(e.startDate)}{e.endDate && e.endDate !== e.startDate ? ` – ${formatIsoPanjang(e.endDate)}` : ''}</span>
                      {e.startTime && <span>{e.startTime}{e.endTime ? ` – ${e.endTime}` : ''}</span>}
                      {e.location && <span>{e.location}</span>}
                    </div>
                    {e.articleSlug && (
                      <Link href={`/berita/${e.articleSlug}`} className="cal-event-link">Baca laporan asal →</Link>
                    )}
                  </div>
                </article>
              ))}

              {(status === 'cuti' || status === 'semua') && (
                <div className="cal-holiday-block">
                  <h3>Cuti umum {tahun} — persekutuan & Negeri Sembilan</h3>
                  {cutiAgenda.map((h) => (
                    <div key={`${h.date}-${h.name}`} className="cal-holiday-row">
                      <span className="cal-holiday-date">{formatIsoPanjang(h.date)}</span>
                      <span className="cal-holiday-name">{h.name}</span>
                      <span className="cal-holiday-scope">
                        {h.scope === 'persekutuan' ? 'Persekutuan' : 'Negeri'}
                        {h.kind === 'gantian' ? ' · ganti' : ''}
                        {h.kind === 'islam' ? ' · Islam' : ''}
                      </span>
                    </div>
                  ))}
                  <p className="cal-source">
                    Sumber: {HOLIDAY_SOURCE.nama} ({HOLIDAY_SOURCE.url}). {HOLIDAY_SOURCE.nota}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        <p className="cal-source cal-source-foot">
          Kalendar awam memaparkan acara yang mempunyai tarikh sah daripada artikel BBK yang diterbitkan.
          Pengurusan acara manual belum disambungkan kepada pangkalan data.
        </p>
      </div>
    </div>
  );
}
