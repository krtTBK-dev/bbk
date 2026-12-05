'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowDownToLine, CheckCircle2, Eye, EyeOff, GripVertical, LayoutTemplate,
  ListChecks, Lock, RotateCcw, Save, Settings2, Trash2, Undo2, UploadCloud,
} from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { cx } from '@/lib/utils';
import {
  HOMEPAGE_SECTION_META, META_BY_ID, createDefaultSections, readLayoutStore, writeLayoutStore,
  type HomepageLayoutStore, type HomepageSectionConfig, type HomepageSectionId, type HomepageZone,
} from '@/lib/homepage-layout';
import {
  discardDraftWarning, guard, removeSectionWarning, resetLayoutWarning,
} from '@/lib/homepage-access';
import { HomepagePreview } from './homepage-preview';

const ZONE_LABEL: Record<HomepageZone, { title: string; hint: string }> = {
  grid: { title: 'Zon muka hadapan', hint: 'Grid dua kolum di atas. Kedudukan tetap — hanya boleh dipaparkan atau disembunyikan.' },
  utama: { title: 'Aliran utama', hint: 'Seret untuk menyusun semula kedudukan dalam halaman.' },
  biro: { title: 'Biro dalam "Liputan Mengikut Bidang"', hint: 'Seret untuk menyusun biro di dalam grid.' },
  sisi: { title: 'Bar sisi Berita Terkini', hint: 'Seret untuk menyusun panel bar sisi.' },
};

function timeLabel(iso: string | null) {
  if (!iso) return '—';
  const date = new Date(iso);
  return date.toLocaleString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function HomepageManager() {
  const { activeRole, publishedArticles } = useNewsroom();
  const [store, setStore] = useState<HomepageLayoutStore>(() => readLayoutStore());
  const [selectedId, setSelectedId] = useState<HomepageSectionId | null>(null);
  const [dragId, setDragId] = useState<HomepageSectionId | null>(null);
  const [overZone, setOverZone] = useState<HomepageZone | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  /**
   * Skrin sempit (mudah alih/tablet): panel tetapan TIDAK boleh diletakkan di
   * kolum kanan kerana kolum itu jatuh ke BAWAH senarai seksyen yang panjang —
   * editor menekan butang edit tetapi panel muncul beribu piksel di bawah,
   * di luar skrin. Pada skrin sempit, panel dibuka SEBARIS di bawah seksyen
   * yang dipilih.
   */
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1100px)');
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  /** Buka/tutup tetapan dan pastikan panel kelihatan. */
  function selectSection(id: HomepageSectionId | null) {
    setSelectedId((current) => (current === id ? null : id));
    if (!narrow) return;
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        /* Baris yang dipilih dibawa ke bahagian atas supaya editor nampak
           SEKSYEN MANA yang sedang disunting, sementara panel sticky muncul
           di bawahnya. Tanpa ini baris tersebut tertutup oleh panel. */
        document.querySelector('.hpm-item.selected')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }, 80);
    });
  }

  const isEditor = activeRole === 'editor';

  const reload = useCallback(() => setStore(readLayoutStore()), []);
  useEffect(reload, [reload]);

  const draft = store.draft.sections;
  const published = store.published.sections;
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(published), [draft, published]);

  function say(kind: 'ok' | 'err', text: string) {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 4200);
  }

  /**
   * Semua tindakan tulis melalui pintu tunggal ini, dan SETIAP perubahan draf
   * ditulis ke localStorage serta-merta. Ini memenuhi keperluan "susunan kekal
   * selepas refresh" tanpa perlu menekan "Simpan Draf" — tetapi ia hanya
   * menulis bahagian `draft`; `published` tidak disentuh, jadi muka hadapan
   * awam kekal sama sehingga "Terbitkan Perubahan" ditekan.
   */
  function commit(action: Parameters<typeof guard>[1], mutate: (current: HomepageLayoutStore) => HomepageLayoutStore) {
    try {
      guard(activeRole, action);
    } catch (error) {
      say('err', error instanceof Error ? error.message : 'Tindakan ditolak.');
      return;
    }
    setStore((current) => {
      const next = mutate(current);
      try {
        writeLayoutStore(next);
      } catch {
        say('err', 'Storan pelayar penuh — perubahan tidak dapat disimpan.');
      }
      return next;
    });
  }

  function patchSection(id: HomepageSectionId, patch: Partial<HomepageSectionConfig>, action: Parameters<typeof guard>[1] = 'edit-settings') {
    commit(action, (current) => ({
      ...current,
      draft: {
        ...current.draft,
        sections: current.draft.sections.map((section) => (section.id === id ? { ...section, ...patch } : section)),
      },
    }));
  }

  function toggleVisible(id: HomepageSectionId) {
    const section = draft.find((item) => item.id === id);
    if (!section) return;
    patchSection(id, { visible: !section.visible }, 'toggle-visible');
    say('ok', section.visible ? 'Seksyen disembunyikan dalam draf.' : 'Seksyen dipaparkan semula dalam draf.');
  }

  function removeSection(id: HomepageSectionId) {
    const section = draft.find((item) => item.id === id);
    if (!section) return;
    const label = META_BY_ID[id]?.label ?? id;
    if (!window.confirm(removeSectionWarning(section, label))) return;
    patchSection(id, { removed: true, visible: false }, 'remove');
    if (selectedId === id) setSelectedId(null);
    say('ok', `“${label}” dibuang daripada muka hadapan. Artikel dan rekod tidak disentuh.`);
  }

  function restoreSection(id: HomepageSectionId) {
    patchSection(id, { removed: false, visible: true }, 'restore-section');
    say('ok', `“${META_BY_ID[id]?.label}” ditambah semula ke muka hadapan.`);
  }

  /** Drag & drop dalam zon yang sama sahaja. */
  function moveSection(sourceId: HomepageSectionId, targetId: HomepageSectionId) {
    if (sourceId === targetId) return;
    const sourceMeta = META_BY_ID[sourceId];
    const targetMeta = META_BY_ID[targetId];
    if (!sourceMeta || !targetMeta || sourceMeta.zone !== targetMeta.zone) {
      say('err', 'Seksyen hanya boleh disusun dalam kumpulan yang sama.');
      return;
    }
    commit('reorder', (current) => {
      const list = [...current.draft.sections];
      const from = list.findIndex((item) => item.id === sourceId);
      const to = list.findIndex((item) => item.id === targetId);
      if (from === -1 || to === -1) return current;
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      return { ...current, draft: { ...current.draft, sections: list } };
    });
  }

  function saveDraft() {
    commit('save-draft', (current) => ({ ...current, draft: { ...current.draft, savedAt: new Date().toISOString() } }));
    say('ok', 'Draf disimpan pada peranti ini. Muka hadapan awam belum berubah.');
  }

  function publish() {
    commit('publish', (current) => {
      const stamp = new Date().toISOString();
      return {
        draft: { ...current.draft, savedAt: stamp },
        published: { sections: current.draft.sections, publishedAt: stamp, savedAt: stamp },
      };
    });
    say('ok', 'Perubahan diterbitkan. Muka hadapan awam kini menggunakan susunan baharu.');
  }

  function discardDraft() {
    if (!window.confirm(discardDraftWarning())) return;
    commit('discard', (current) => ({ ...current, draft: { ...current.published } }));
    say('ok', 'Draf dibatalkan. Draf kini sama dengan susunan yang diterbitkan.');
  }

  function resetLayout() {
    if (!window.confirm(resetLayoutWarning())) return;
    commit('reset', (current) => ({ ...current, draft: { ...current.draft, sections: createDefaultSections() } }));
    say('ok', 'Susun atur asal dipulihkan dalam draf. Tekan “Terbitkan Perubahan” untuk menggunakannya pada muka hadapan.');
  }

  /* ---- Senarai mengikut zon (susunan draf) ---- */
  const zones: HomepageZone[] = ['grid', 'utama', 'biro', 'sisi'];
  const byZone = (zone: HomepageZone) => draft.filter((section) => META_BY_ID[section.id]?.zone === zone);
  const removedSections = draft.filter((section) => section.removed);
  const selected = selectedId ? draft.find((section) => section.id === selectedId) ?? null : null;

  /** Panel tetapan — dirender di kolum kanan (skrin lebar) atau sebaris (skrin sempit). */
  const settingsPanel = selected ? (
    <section className="admin-panel hpm-settings">
      <div className="hpm-zone-head">
        <div><h3>Edit tetapan — {META_BY_ID[selected.id].label}</h3><p>{META_BY_ID[selected.id].hint}</p></div>
        <button className="hpm-close" onClick={() => selectSection(null)}>Tutup</button>
      </div>

      {META_BY_ID[selected.id].canTitle && (
        <label className="hpm-field">Tajuk seksyen
          <input value={selected.title ?? ''} maxLength={120} onChange={(event) => patchSection(selected.id, { title: event.target.value })} />
        </label>
      )}
      {META_BY_ID[selected.id].canSubtitle && (
        <label className="hpm-field">Subtajuk / eyebrow
          <input value={selected.subtitle ?? ''} maxLength={120} onChange={(event) => patchSection(selected.id, { subtitle: event.target.value })} />
        </label>
      )}
      {META_BY_ID[selected.id].limitRange && (
        <label className="hpm-field">Bilangan artikel dipaparkan
          <input
            type="number"
            min={META_BY_ID[selected.id].limitRange![0]}
            max={META_BY_ID[selected.id].limitRange![1]}
            value={selected.limit ?? META_BY_ID[selected.id].limitRange![0]}
            onChange={(event) => patchSection(selected.id, { limit: Number(event.target.value) })}
          />
          <small>Julat dibenarkan: {META_BY_ID[selected.id].limitRange![0]}–{META_BY_ID[selected.id].limitRange![1]}</small>
        </label>
      )}
      {META_BY_ID[selected.id].canToggleMedia && (
        <div className="hpm-toggles">
          <label><input type="checkbox" checked={selected.showImage !== false} onChange={(event) => patchSection(selected.id, { showImage: event.target.checked })} /> Paparkan imej</label>
          <label><input type="checkbox" checked={selected.showSummary !== false} onChange={(event) => patchSection(selected.id, { showSummary: event.target.checked })} /> Paparkan ringkasan</label>
        </div>
      )}

      {META_BY_ID[selected.id].canPickArticles && (
        <div className="hpm-picks">
          <div className="hpm-picks-head">
            <strong>Pilih artikel (maksimum 8)</strong>
            <small>{(selected.picks ?? []).length}/8 dipilih · susunan ikut senarai</small>
          </div>
          <ul>
            {(selected.picks ?? []).map((slug, index) => {
              const article = publishedArticles.find((item) => item.slug === slug);
              return (
                <li key={slug}>
                  <span className="hpm-pick-index">{index + 1}</span>
                  <span className="hpm-pick-name">{article?.title ?? slug}</span>
                  <button title="Naik" onClick={() => {
                    const next = [...(selected.picks ?? [])];
                    if (index > 0) { [next[index - 1], next[index]] = [next[index], next[index - 1]]; patchSection(selected.id, { picks: next }); }
                  }}>↑</button>
                  <button title="Turun" onClick={() => {
                    const next = [...(selected.picks ?? [])];
                    if (index < next.length - 1) { [next[index + 1], next[index]] = [next[index], next[index + 1]]; patchSection(selected.id, { picks: next }); }
                  }}>↓</button>
                  <button title="Buang" onClick={() => patchSection(selected.id, { picks: (selected.picks ?? []).filter((item) => item !== slug) })}>×</button>
                </li>
              );
            })}
          </ul>
          <label className="hpm-field">Tambah artikel
            <select
              value=""
              onChange={(event) => {
                const slug = event.target.value;
                if (!slug) return;
                const picks = selected.picks ?? [];
                if (picks.includes(slug)) return;
                if (picks.length >= 8) { say('err', 'Maksimum 8 artikel. Buang satu dahulu.'); return; }
                patchSection(selected.id, { picks: [...picks, slug] });
              }}
            >
              <option value="">— Pilih artikel —</option>
              {publishedArticles.filter((article) => !(selected.picks ?? []).includes(article.slug)).map((article) => (
                <option key={article.slug} value={article.slug}>{article.title}</option>
              ))}
            </select>
          </label>
          <p className="hpm-hint">Jika senarai kosong, muka hadapan kembali memilih artikel bertanda “pilihan editor” secara automatik.</p>
        </div>
      )}

      <p className="hpm-lock-note"><Lock size={13} /> Modul ini tidak boleh mengubah kod, CSS, header, navigasi atau footer.</p>
    </section>
  ) : null;

  if (!isEditor) {
    /* Jaring keselamatan UI: AdminShell juga memaksa modul lain untuk reporter. */
    return (
      <section className="admin-panel hpm-locked">
        <Lock size={26} />
        <h2>Modul terhad kepada EDITOR</h2>
        <p>Peranan semasa bukan editor. Modul Pengurus Susun Atur Halaman Utama tidak boleh dibuka.</p>
      </section>
    );
  }

  return (
    <div className="hpm">
      {/* ---- Kepala modul ---- */}
      <section className="admin-panel hpm-head">
        <div className="hpm-head-copy">
          <span className="hpm-kicker"><LayoutTemplate size={15} /> HOMEPAGE VISUAL MANAGER</span>
          <h2>Pengurus Susun Atur Halaman Utama</h2>
          <p>
            Mengurus seksyen muka hadapan <code>/</code> sahaja. Header, top bar, logo, masthead,
            navigasi, footer dan halaman lain <strong>tidak</strong> boleh diubah dari sini.
          </p>
        </div>
        <div className="hpm-status">
          <span className={cx('hpm-pill', dirty ? 'draft' : 'clean')}>
            {dirty ? <><AlertTriangle size={13} /> Draf belum diterbitkan</> : <><CheckCircle2 size={13} /> Selaras dengan terbitan</>}
          </span>
          <small>Terbit terakhir: {timeLabel(store.published.publishedAt)}</small>
          <small>Draf disimpan: {timeLabel(store.draft.savedAt)}</small>
        </div>
      </section>

      {notice && (
        <div className={cx('hpm-notice', notice.kind)}>
          {notice.kind === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* ---- Bar tindakan ---- */}
      <section className="admin-panel hpm-actions">
        <button className="button button-primary" onClick={publish} disabled={!dirty}>
          <UploadCloud size={16} /> Terbitkan Perubahan
        </button>
        <button className="button hpm-btn-outline" onClick={saveDraft}>
          <Save size={16} /> Simpan Draf
        </button>
        <button className="button hpm-btn-outline" onClick={() => setShowPreview((v) => !v)}>
          {showPreview ? <EyeOff size={16} /> : <Eye size={16} />} {showPreview ? 'Tutup Preview' : 'Preview'}
        </button>
        <button className="button hpm-btn-outline" onClick={discardDraft} disabled={!dirty}>
          <Undo2 size={16} /> Batalkan Perubahan
        </button>
        <button className="button hpm-btn-danger" onClick={resetLayout}>
          <RotateCcw size={16} /> Pulihkan Susun Atur Asal
        </button>
      </section>

      <div className={cx('hpm-grid', showPreview && 'with-preview')}>
        {/* ---- Senarai seksyen ---- */}
        <div className="hpm-column">
          {zones.map((zone) => {
            const list = byZone(zone);
            if (list.length === 0) return null;
            const meta = ZONE_LABEL[zone];
            return (
              <section className="admin-panel hpm-zone" key={zone}>
                <div className="hpm-zone-head">
                  <div>
                    <h3>{meta.title}</h3>
                    <p>{meta.hint}</p>
                  </div>
                  <span className="hpm-count">{list.filter((section) => !section.removed && section.visible).length}/{list.length}</span>
                </div>
                <ul className="hpm-list">
                  {list.map((section) => {
                    const metaInfo = META_BY_ID[section.id];
                    const status = section.removed ? 'removed' : section.visible ? 'shown' : 'hidden';
                    return (
                      <li
                        key={section.id}
                        className={cx('hpm-item', status, selectedId === section.id && 'selected', dragId === section.id && 'dragging')}
                        draggable={metaInfo.draggable}
                        onDragStart={() => setDragId(section.id)}
                        onDragEnd={() => { setDragId(null); setOverZone(null); }}
                        onDragOver={(event) => {
                          if (!metaInfo.draggable) return;
                          event.preventDefault();
                          setOverZone(zone);
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          if (dragId) moveSection(dragId, section.id);
                          setDragId(null);
                          setOverZone(null);
                        }}
                      >
                        <span className={cx('hpm-grip', !metaInfo.draggable && 'locked')} title={metaInfo.draggable ? 'Seret untuk menyusun' : 'Kedudukan tetap'}>
                          {metaInfo.draggable ? <GripVertical size={17} /> : <Lock size={14} />}
                        </span>
                        <div className="hpm-item-body" onClick={() => selectSection(section.id)}>
                          <div className="hpm-item-title">
                            <strong>{metaInfo.label}</strong>
                            <span className={cx('hpm-badge', status)}>
                              {status === 'shown' ? 'Dipaparkan' : status === 'hidden' ? 'Disembunyikan' : 'Dibuang'}
                            </span>
                          </div>
                          <small>{section.title || metaInfo.label}{section.limit ? ` · ${section.limit} artikel` : ''}</small>
                        </div>
                        <div className="hpm-item-tools">
                          <button title="Edit tetapan" onClick={() => selectSection(section.id)}><Settings2 size={15} /></button>
                          {section.removed ? (
                            <button title="Tambah semula" onClick={() => restoreSection(section.id)}><ArrowDownToLine size={15} /></button>
                          ) : (
                            <>
                              <button title={section.visible ? 'Sembunyikan' : 'Paparkan'} onClick={() => toggleVisible(section.id)}>
                                {section.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                              </button>
                              <button title="Buang daripada muka hadapan" className="danger" onClick={() => removeSection(section.id)}><Trash2 size={15} /></button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          {/* ---- Komponen tersedia ---- */}
          <section className="admin-panel hpm-zone">
            <div className="hpm-zone-head">
              <div>
                <h3>Komponen tersedia</h3>
                <p>Seksyen yang telah <strong>dibuang</strong>. Seksyen yang hanya disembunyikan kekal dalam kumpulannya dengan label “Disembunyikan”.</p>
              </div>
              <span className="hpm-count">{removedSections.length}</span>
            </div>
            {removedSections.length === 0 ? (
              <p className="hpm-empty"><ListChecks size={16} /> Tiada seksyen dibuang. Semua berada dalam muka hadapan.</p>
            ) : (
              <ul className="hpm-list hpm-available">
                {removedSections.map((section) => (
                  <li key={section.id} className="hpm-item removed">
                    <span className="hpm-grip locked"><Lock size={14} /></span>
                    <div className="hpm-item-body"><div className="hpm-item-title"><strong>{META_BY_ID[section.id].label}</strong><span className="hpm-badge removed">Dibuang</span></div><small>{ZONE_LABEL[META_BY_ID[section.id].zone].title}</small></div>
                    <div className="hpm-item-tools"><button title="Tambah semula" onClick={() => restoreSection(section.id)}><ArrowDownToLine size={15} /></button></div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Skrin sempit: panel tetapan dibuka sebaris, terus di bawah senarai. */}
        {narrow && settingsPanel}

        {/* ---- Panel tetapan + preview ---- */}
        {showPreview && (
          <div className="hpm-column">
            {narrow ? null : settingsPanel}
            {selected ? null : (
              <section className="admin-panel hpm-preview-panel">
                <div className="hpm-zone-head">
                  <div><h3>Live Preview</h3><p>Pratonton draf. Pengunjung masih melihat versi yang diterbitkan sehingga anda menekan “Terbitkan Perubahan”.</p></div>
                </div>
                <HomepagePreview sections={draft} />
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
