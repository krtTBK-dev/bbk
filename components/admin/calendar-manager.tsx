'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, CalendarDays, CheckCircle2, Clock, Copy, Image as ImageIcon, Pencil,
  Plus, Save, Trash2, X, RotateCcw, ExternalLink, Lock,
} from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { categories, initialBureaus } from '@/lib/data';
import {
  STATUS_LABEL, type CalendarDateKind, type CalendarEvent, type CalendarEventStatus,
} from '@/lib/calendar/types';
import {
  mergeEvents, newEventId, readCalendarStore, writeCalendarStore,
} from '@/lib/calendar/events';
import { todayIso } from '@/lib/calendar/grid';
import { HOLIDAY_SOURCE, holidaysForYear } from '@/lib/calendar/holidays-my';

type Draf = Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt' | 'source'> & { id?: string };

const kosong = (): Draf => ({
  title: '',
  description: '',
  startDate: todayIso(),
  endDate: '',
  startTime: '',
  endTime: '',
  location: '',
  category: categories[0].slug,
  bureauId: initialBureaus[0].id,
  posterUrl: '',
  status: 'akan-datang',
  registrationUrl: '',
  dateKind: 'kejadian',
  articleSlug: '',
  articleTitle: '',
  articleId: '',
  internalNote: '',
});

export function CalendarManager() {
  const { activeRole, settings } = useNewsroom();
  const [semua, setSemua] = useState<CalendarEvent[]>([]);
  const [draf, setDraf] = useState<Draf>(kosong());
  const [modSunting, setModSunting] = useState(false);
  const [notis, setNotis] = useState<{ jenis: 'ok' | 'err' | 'info'; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [tapis, setTapis] = useState('semua');
  const failRef = useRef<HTMLInputElement>(null);

  const muat = useCallback(() => {
    setSemua(mergeEvents(readCalendarStore().events));
  }, []);
  useEffect(() => { muat(); }, [muat]);

  const editorSahaja = activeRole === 'editor';
  const acaraEditor = useMemo(() => semua.filter((e) => e.source !== 'artikel'), [semua]);
  const acaraSeed = useMemo(() => semua.filter((e) => e.source === 'seed'), [semua]);
  const acaraArtikel = useMemo(() => semua.filter((e) => e.source === 'artikel'), [semua]);

  const senarai = useMemo(() => {
    if (tapis === 'seed') return acaraSeed;
    if (tapis === 'editor') return acaraEditor;
    if (tapis === 'artikel') return acaraArtikel;
    if (tapis === 'akan-datang') return semua.filter((e) => e.startDate >= todayIso());
    if (tapis === 'selesai') return semua.filter((e) => e.startDate < todayIso());
    return semua;
  }, [semua, tapis, acaraEditor, acaraArtikel]);

  function simpanDraf() {
    if (!editorSahaja) return;
    if (!draf.title.trim()) { setNotis({ jenis: 'err', teks: 'Nama aktiviti wajib diisi.' }); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draf.startDate)) { setNotis({ jenis: 'err', teks: 'Tarikh mula mesti sah.' }); return; }
    if (draf.endDate && draf.endDate < draf.startDate) {
      setNotis({ jenis: 'err', teks: 'Tarikh tamat tidak boleh sebelum tarikh mula.' }); return;
    }

    const store = readCalendarStore();
    const kini = new Date().toISOString();
    const rekod: CalendarEvent = {
      ...(draf as CalendarEvent),
      id: draf.id ?? newEventId(),
      source: 'editor',
      createdAt: draf.id
        ? store.events.find((e) => e.id === draf.id)?.createdAt ?? kini
        : kini,
      updatedAt: kini,
      createdBy: settings.editorName,
    };

    const idx = store.events.findIndex((e) => e.id === rekod.id);
    if (idx >= 0) store.events[idx] = rekod;
    else store.events.push(rekod);

    try {
      writeCalendarStore(store);
    } catch {
      setNotis({ jenis: 'err', teks: 'Storan pelayar penuh. Sila padam poster atau rekod lama.' });
      return;
    }
    muat();
    setDraf(kosong());
    setModSunting(false);
    setNotis({ jenis: 'ok', teks: idx >= 0 ? 'Aktiviti dikemas kini.' : 'Aktiviti diterbitkan ke kalendar awam.' });
  }

  function sunting(e: CalendarEvent) {
    if (!editorSahaja) return;
    if (e.source === 'artikel') {
      setNotis({ jenis: 'info', teks: 'Rekod ini dijana daripada artikel. Suntingan dibuat pada artikel asal supaya tiada rekod berganda.' });
      return;
    }
    // Rekod seed (daripada dokumen rasmi) boleh disunting — salinan editor
    // akan menggantikannya, jadi tiada data hilang.
    setDraf({ ...e });
    setModSunting(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function tukarStatus(e: CalendarEvent, status: CalendarEventStatus) {
    if (!editorSahaja) return;
    const store = readCalendarStore();
    const kini = new Date().toISOString();
    const rekod = store.events.find((x) => x.id === e.id);
    if (!rekod) {
      if (e.source === 'artikel') {
        setNotis({ jenis: 'info', teks: 'Rekod artikel — status ditentukan oleh artikel asal.' });
        return;
      }
      // Rekod seed: salin dahulu supaya aktiviti asal tidak hilang.
      store.events.push({ ...e, status, updatedAt: kini, createdBy: settings.editorName });
      writeCalendarStore(store);
      muat();
      setNotis({ jenis: 'ok', teks: `Status ditukar kepada “${STATUS_LABEL[status]}”.` });
      return;
    }
    rekod.status = status;
    rekod.updatedAt = kini;
    writeCalendarStore(store);
    muat();
    setNotis({ jenis: 'ok', teks: `Status ditukar kepada “${STATUS_LABEL[status]}”.` });
  }

  function buang(e: CalendarEvent) {
    if (!editorSahaja) return;
    if (e.source === 'artikel') {
      setNotis({ jenis: 'info', teks: 'Rekod artikel tidak boleh dibuang dari sini — padam artikel asal jika perlu.' });
      return;
    }
    // Pengesahan wajib sebelum membuang rekod kalendar. Rekod seed
    // dikembalikan dalam senarai kerana ia sumber dokumen rasmi.
    if (!window.confirm(`Buang aktiviti “${e.title}” daripada kalendar?\n\nArtikel dan laporan asal TIDAK terjejas.`)) return;
    const store = readCalendarStore();
    store.events = store.events.filter((x) => x.id !== e.id);
    writeCalendarStore(store);
    muat();
    setNotis({ jenis: 'ok', teks: 'Aktiviti dibuang daripada kalendar.' });
  }

  function pulihkan() {
    setDraf(kosong());
    setModSunting(false);
    setNotis({ jenis: 'info', teks: 'Borang dikosongkan. Rekod sedia ada tidak diubah.' });
  }

  async function muatPoster(file: File) {
    if (!editorSahaja) return;
    setSibuk(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('gagal'));
        reader.readAsDataURL(file);
      });
      // Mampat melalui kanvas: localStorage terhad ~5 MB.
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('gagal'));
        i.src = dataUrl;
      });
      const maks = 640;
      const skala = Math.min(1, maks / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * skala);
      c.height = Math.round(img.height * skala);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      setDraf((d) => ({ ...d, posterUrl: c.toDataURL('image/jpeg', 0.72) }));
      setNotis({ jenis: 'ok', teks: 'Poster dimuatkan (dimampatkan).' });
    } catch {
      setNotis({ jenis: 'err', teks: 'Fail imej tidak dapat dibaca.' });
    } finally {
      setSibuk(false);
    }
  }

  const cutiTahun = holidaysForYear(Number(todayIso().slice(0, 4)));

  return (
    <div className="calm">
      {!editorSahaja && (
        <div className="calm-lock">
          <Lock size={18} />
          <div>
            <strong>Pengurusan kalendar untuk Ketua Editor sahaja.</strong>
            <p>Pembaca awam hanya boleh melihat kalendar. Kawalan peranan ini ialah kawalan paparan
              hadapan sahaja — ia bukan keselamatan backend.</p>
          </div>
        </div>
      )}

      {notis && (
        <div className={`calm-notice ${notis.jenis}`} role="status">
          {notis.jenis === 'err' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
          <span>{notis.teks}</span>
          <button type="button" className="calm-notice-x" onClick={() => setNotis(null)} aria-label="Tutup">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="calm-grid">
        {/* ---------------- Borang ---------------- */}
        <section className="calm-card">
          <header className="calm-card-head">
            <h2>{modSunting ? <><Pencil size={16} /> Sunting aktiviti</> : <><Plus size={16} /> Aktiviti baharu</>}</h2>
            <span className="calm-badge">{modSunting ? 'Suntingan' : 'Rekod baharu'}</span>
          </header>

          <fieldset className="calm-fields" disabled={!editorSahaja}>
            <label className="hpm-field">Nama aktiviti *
              <input type="text" value={draf.title} onChange={(e) => setDraf({ ...draf, title: e.target.value })}
                placeholder="Contoh: Kejohanan Futsal Komuniti" maxLength={140} />
            </label>

            <label className="hpm-field">Keterangan ringkas
              <textarea rows={3} value={draf.description} maxLength={400}
                onChange={(e) => setDraf({ ...draf, description: e.target.value })}
                placeholder="Dua tiga baris tentang aktiviti ini." />
            </label>

            <div className="calm-row">
              <label className="hpm-field">Tarikh mula *
                <input type="date" value={draf.startDate} onChange={(e) => setDraf({ ...draf, startDate: e.target.value })} />
              </label>
              <label className="hpm-field">Tarikh tamat (jika berbilang hari)
                <input type="date" value={draf.endDate ?? ''} onChange={(e) => setDraf({ ...draf, endDate: e.target.value })} />
              </label>
            </div>

            <div className="calm-row">
              <label className="hpm-field">Masa mula
                <input type="time" value={draf.startTime ?? ''} onChange={(e) => setDraf({ ...draf, startTime: e.target.value })} />
              </label>
              <label className="hpm-field">Masa tamat
                <input type="time" value={draf.endTime ?? ''} onChange={(e) => setDraf({ ...draf, endTime: e.target.value })} />
              </label>
            </div>

            <label className="hpm-field">Lokasi
              <input type="text" value={draf.location ?? ''} onChange={(e) => setDraf({ ...draf, location: e.target.value })}
                placeholder="Contoh: Dewan Komuniti Taman Bukit Kepayang" maxLength={140} />
            </label>

            <div className="calm-row">
              <label className="hpm-field">Kategori
                <select value={draf.category} onChange={(e) => setDraf({ ...draf, category: e.target.value })}>
                  {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
                </select>
              </label>
              <label className="hpm-field">Biro penganjur / berkaitan
                <select value={draf.bureauId ?? ''} onChange={(e) => setDraf({ ...draf, bureauId: e.target.value })}>
                  <option value="">Tiada biro</option>
                  {initialBureaus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
            </div>

            <label className="hpm-field">Jenis tarikh (dipaparkan kepada pembaca)
              <select value={draf.dateKind} onChange={(e) => setDraf({ ...draf, dateKind: e.target.value as CalendarDateKind })}>
                <option value="kejadian">Tarikh kejadian</option>
                <option value="mesyuarat">Tarikh mesyuarat</option>
                <option value="penerbitan">Tarikh penerbitan artikel</option>
              </select>
              <small>Kalendar menggunakan tarikh kejadian sebagai tarikh utama. Tarikh penerbitan hanya digunakan jika tiada tarikh kejadian.</small>
            </label>

            <label className="hpm-field">Status aktiviti
              <select value={draf.status} onChange={(e) => setDraf({ ...draf, status: e.target.value as CalendarEventStatus })}>
                {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>

            <label className="hpm-field">Pautan pendaftaran / maklumat tambahan
              <input type="url" value={draf.registrationUrl ?? ''} onChange={(e) => setDraf({ ...draf, registrationUrl: e.target.value })}
                placeholder="https://" />
            </label>

            <label className="hpm-field">Pautan artikel / laporan BBK
              <input type="text" value={draf.articleSlug ?? ''} onChange={(e) => setDraf({ ...draf, articleSlug: e.target.value.trim() })}
                placeholder="slug artikel, cth. kepayang-fc-4-3-tmg-fc" />
              <small>Jika diisi, rekod kalendar akan memaut terus kepada laporan asal dan tidak akan berganda dengan rekod janaan artikel.</small>
            </label>

            <div className="hpm-field">Poster / bahan promosi
              <div className="calm-poster">
                {draf.posterUrl ? <img src={draf.posterUrl} alt="Poster aktiviti" /> : <div className="calm-poster-empty"><ImageIcon size={22} /><span>Tiada poster</span></div>}
                <div className="calm-poster-actions">
                  <button type="button" className="button hpm-btn-outline" onClick={() => failRef.current?.click()} disabled={sibuk}>
                    <ImageIcon size={15} /> {sibuk ? 'Memproses…' : 'Muat naik poster'}
                  </button>
                  {draf.posterUrl && (
                    <button type="button" className="button hpm-btn-outline" onClick={() => setDraf({ ...draf, posterUrl: '' })}>
                      <Trash2 size={15} /> Buang
                    </button>
                  )}
                  <input ref={failRef} type="file" accept="image/*" hidden
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void muatPoster(f); e.target.value = ''; }} />
                </div>
              </div>
            </div>

            <label className="hpm-field">Catatan dalaman (tidak dipaparkan kepada pembaca)
              <textarea rows={2} value={draf.internalNote ?? ''} onChange={(e) => setDraf({ ...draf, internalNote: e.target.value })} />
            </label>
          </fieldset>

          <div className="hpm-actions">
            <button type="button" className="button button-primary" onClick={simpanDraf} disabled={!editorSahaja}>
              <Save size={16} /> {modSunting ? 'Simpan perubahan' : 'Terbitkan aktiviti'}
            </button>
            <button type="button" className="button hpm-btn-outline" onClick={pulihkan} disabled={!editorSahaja}>
              <RotateCcw size={16} /> Kosongkan borang
            </button>
          </div>

          <p className="calm-note">
            Aktiviti yang disimpan terus muncul pada tarikh berkaitan dalam kalendar awam kerana
            storan prototaip ini dibaca serta-merta. Tiada backend, tiada Supabase — data kekal
            pada pelayar ini sahaja.
          </p>
        </section>

        {/* ---------------- Senarai rekod ---------------- */}
        <section className="calm-card">
          <header className="calm-card-head">
            <h2><CalendarDays size={16} /> Rekod kalendar</h2>
            <span className="calm-badge">{semua.length} rekod</span>
          </header>

          <div className="calm-tabs">
            {[
              ['semua', `Semua (${semua.length})`],
              ['seed', `Aktiviti berjadual (${acaraSeed.length})`],
              ['editor', `Aktiviti editor (${acaraEditor.length})`],
              ['artikel', `Daripada artikel (${acaraArtikel.length})`],
              ['akan-datang', 'Akan datang'],
              ['selesai', 'Telah berlalu'],
            ].map(([v, l]) => (
              <button key={v} type="button" className={tapis === v ? 'aktif' : ''} onClick={() => setTapis(v)}>{l}</button>
            ))}
          </div>

          {senarai.length === 0 && (
            <div className="calm-empty"><CalendarDays size={26} /><p>Tiada rekod dalam penapis ini.</p></div>
          )}

          <ul className="calm-list">
            {senarai.map((e) => (
              <li key={e.id} className={`calm-item ${e.source === 'artikel' ? 'dari-artikel' : ''}`}>
                <div className="calm-item-top">
                  <span className="calm-item-date">{e.startDate}</span>
                  <span className={`cal-status cal-status-${e.status}`}>{STATUS_LABEL[e.status]}</span>
                  <span className={`calm-src ${e.source}`}>{e.source === 'artikel' ? 'Daripada artikel' : e.source === 'seed' ? 'Dokumen rasmi' : 'Aktiviti editor'}</span>
                </div>
                <h3>{e.title}</h3>
                <div className="calm-item-meta">
                  <span>{categories.find((c) => c.slug === e.category)?.name ?? e.category}</span>
                  {e.bureauId && <span>· {initialBureaus.find((b) => b.id === e.bureauId)?.shortName ?? e.bureauId}</span>}
                  {e.startTime && <span><Clock size={12} /> {e.startTime}{e.endTime ? `–${e.endTime}` : ''}</span>}
                </div>

                <div className="calm-item-actions">
                  {e.articleSlug && (
                    <a className="calm-mini" href={`/berita/${e.articleSlug}`} target="_blank" rel="noreferrer">
                      <ExternalLink size={13} /> Laporan asal
                    </a>
                  )}
                  <button type="button" className="calm-mini" onClick={() => sunting(e)} disabled={!editorSahaja}>
                    <Pencil size={13} /> Sunting
                  </button>
                  <button type="button" className="calm-mini" onClick={() => tukarStatus(e, 'selesai')} disabled={!editorSahaja}>
                    <CheckCircle2 size={13} /> Tanda selesai
                  </button>
                  <button type="button" className="calm-mini" onClick={() => tukarStatus(e, 'ditunda')} disabled={!editorSahaja}>
                    Tunda
                  </button>
                  <button type="button" className="calm-mini" onClick={() => tukarStatus(e, 'dibatalkan')} disabled={!editorSahaja}>
                    Batal
                  </button>
                  <button type="button" className="calm-mini danger" onClick={() => buang(e)} disabled={!editorSahaja}>
                    <Trash2 size={13} /> Buang
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* ---------------- Rujukan cuti ---------------- */}
      <section className="calm-card calm-holidays">
        <header className="calm-card-head">
          <h2><Copy size={16} /> Rujukan cuti umum {todayIso().slice(0, 4)}</h2>
          <span className="calm-badge">{cutiTahun.length} hari</span>
        </header>
        <p className="calm-note">
          Senarai ini dibaca terus daripada fail data cuti (<code>lib/calendar/holidays-my.ts</code>).
          Ia boleh dikemas kini setiap tahun TANPA mengubah kod paparan kalendar.
        </p>
        <div className="calm-holiday-grid">
          {cutiTahun.map((h) => (
            <div key={`${h.date}-${h.name}`} className={`calm-holiday ${h.kind}`}>
              <span className="d">{h.date}</span>
              <span className="n">{h.name}</span>
              <span className="s">{h.scope === 'persekutuan' ? 'Persekutuan' : 'Negeri'}{h.kind === 'gantian' ? ' · ganti' : ''}</span>
            </div>
          ))}
        </div>
        <p className="calm-source">Sumber: {HOLIDAY_SOURCE.nama} — {HOLIDAY_SOURCE.url}</p>
      </section>
    </div>
  );
}
