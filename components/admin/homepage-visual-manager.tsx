'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, RotateCcw, Save } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import {
  HOMEPAGE_SECTION_META,
  createDefaultSections,
  type HomepageSectionConfig,
  type HomepageSectionId,
  type HomepageZone,
} from '@/lib/homepage-layout';

const ZONES: Array<{ id: HomepageZone; label: string; description: string }> = [
  { id: 'grid', label: 'Grid muka hadapan', description: 'Kedudukan grid utama dikekalkan; tajuk dan jumlah paparan boleh diubah.' },
  { id: 'utama', label: 'Aliran utama', description: 'Susun seksyen kandungan selepas grid utama.' },
  { id: 'biro', label: 'Liputan mengikut biro', description: 'Susun dan hidup/matikan blok setiap biro.' },
  { id: 'sisi', label: 'Bar sisi', description: 'Susun panel yang dipaparkan di sisi berita terkini.' },
];

export function HomepageVisualManager() {
  const { articles } = useNewsroom();
  const [sections, setSections] = useState<HomepageSectionConfig[]>(() => createDefaultSections());
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch('/api/editorial/homepage-layout', { cache: 'no-store' });
        const payload = await response.json().catch(() => ({})) as { sections?: HomepageSectionConfig[] | null; error?: string };
        if (!response.ok) throw new Error(payload.error || 'Susun atur muka hadapan tidak dapat dimuatkan.');
        if (Array.isArray(payload.sections) && payload.sections.length === createDefaultSections().length && !cancelled) {
          setSections(payload.sections);
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Susun atur muka hadapan tidak dapat dimuatkan.');
      } finally {
        if (!cancelled) setReady(true);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  function updateSection(id: HomepageSectionId, patch: Partial<HomepageSectionConfig>) {
    setSections((current) => current.map((section) => section.id === id ? { ...section, ...patch } : section));
  }

  function moveSection(id: HomepageSectionId, direction: -1 | 1) {
    setSections((current) => {
      const currentIndex = current.findIndex((section) => section.id === id);
      const zone = HOMEPAGE_SECTION_META.find((meta) => meta.id === id)?.zone;
      if (currentIndex < 0 || !zone) return current;
      const siblings = current.map((section, index) => ({ section, index }))
        .filter(({ section }) => HOMEPAGE_SECTION_META.find((meta) => meta.id === section.id)?.zone === zone);
      const position = siblings.findIndex(({ section }) => section.id === id);
      const target = siblings[position + direction];
      if (!target) return current;
      const next = [...current];
      [next[currentIndex], next[target.index]] = [next[target.index], next[currentIndex]];
      return next;
    });
  }

  async function save() {
    setBusy(true); setError(''); setFeedback('');
    try {
      const response = await fetch('/api/editorial/homepage-layout', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sections }),
      });
      const payload = await response.json().catch(() => ({})) as { code?: string; error?: string };
      if (!response.ok || payload.code !== 'SAVED') throw new Error(payload.error || 'Perubahan tidak disimpan.');
      setFeedback('Susun atur muka hadapan berjaya disimpan dan diterbitkan.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Susun atur muka hadapan gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  function togglePick(section: HomepageSectionConfig, slug: string, checked: boolean) {
    const picks = section.picks ?? [];
    const next = checked
      ? [...picks.filter((item) => item !== slug), slug].slice(0, 8)
      : picks.filter((item) => item !== slug);
    updateSection(section.id, { picks: next });
  }

  return <div className="site-content-manager">
    <section className="admin-panel">
      <div className="admin-panel-head">
        <div>
          <h2>Pengurus visual muka hadapan</h2>
          <p>Susun kandungan, ubah tajuk seksyen dan kawal apa yang dilihat pembaca. Perubahan disimpan di backend staging.</p>
        </div>
      </div>
      <div className="settings-footnote">Menyembunyikan seksyen tidak memadam artikel. Artikel hanya muncul kepada pembaca selepas diterbitkan.</div>
      {ZONES.map((zone) => {
        const zoneSections = sections.filter((section) => HOMEPAGE_SECTION_META.find((meta) => meta.id === section.id)?.zone === zone.id);
        return <section key={zone.id} className="admin-panel homepage-layout-zone">
          <div className="admin-panel-head">
            <div><h2>{zone.label}</h2><p>{zone.description}</p></div>
          </div>
          <div className="admin-panel-list">
            {zoneSections.map((section, index) => {
              const meta = HOMEPAGE_SECTION_META.find((item) => item.id === section.id)!;
              const range = meta.limitRange;
              return <article key={section.id} className="admin-announcement-row homepage-layout-row">
                <div className="homepage-layout-fields">
                  <div className="homepage-layout-title-row">
                    <strong>{meta.label}</strong>
                    <label><input type="checkbox" checked={section.visible && !section.removed} onChange={(event) => updateSection(section.id, { visible: event.target.checked, removed: false })} /> Paparkan</label>
                  </div>
                  <p>{meta.hint}</p>
                  {meta.canTitle && <label>Tajuk paparan<input maxLength={120} value={section.title ?? ''} onChange={(event) => updateSection(section.id, { title: event.target.value })} /></label>}
                  {meta.canSubtitle && <label>Subtajuk<input maxLength={180} value={section.subtitle ?? ''} onChange={(event) => updateSection(section.id, { subtitle: event.target.value })} /></label>}
                  {range && <label>Jumlah artikel / item<input type="number" min={range[0]} max={range[1]} value={section.limit ?? range[1]} onChange={(event) => {
                    if (event.target.value === '') return;
                    updateSection(section.id, { limit: Math.max(range[0], Math.min(range[1], Number(event.target.value))) });
                  }} /></label>}
                  {meta.canToggleMedia && <div className="homepage-layout-toggles">
                    <label><input type="checkbox" checked={section.showImage !== false} onChange={(event) => updateSection(section.id, { showImage: event.target.checked })} /> Paparkan gambar</label>
                    <label><input type="checkbox" checked={section.showSummary !== false} onChange={(event) => updateSection(section.id, { showSummary: event.target.checked })} /> Paparkan ringkasan</label>
                  </div>}
                  {meta.canPickArticles && <fieldset className="homepage-layout-picks">
                    <legend>Pilihan editor (maksimum 8, ikut turutan pilihan)</legend>
                    {articles.filter((article) => article.status === 'published').map((article) => <label key={article.id}>
                      <input type="checkbox" checked={(section.picks ?? []).includes(article.slug)} disabled={!(section.picks ?? []).includes(article.slug) && (section.picks ?? []).length >= 8} onChange={(event) => togglePick(section, article.slug, event.target.checked)} />
                      {article.title}
                    </label>)}
                    {!articles.some((article) => article.status === 'published') && <p>Tiada artikel diterbitkan untuk dipilih.</p>}
                  </fieldset>}
                </div>
                {meta.draggable && <div className="homepage-layout-order">
                  <button type="button" className="button admin-secondary-button" disabled={busy || index === 0} onClick={() => moveSection(section.id, -1)} aria-label={'Naikkan ' + meta.label}><ArrowUp size={15} /></button>
                  <button type="button" className="button admin-secondary-button" disabled={busy || index === zoneSections.length - 1} onClick={() => moveSection(section.id, 1)} aria-label={'Turunkan ' + meta.label}><ArrowDown size={15} /></button>
                </div>}
              </article>;
            })}
          </div>
        </section>;
      })}
      <div className="admin-panel-actions">
        <button type="button" className="button admin-secondary-button" disabled={busy || !ready} onClick={() => { setSections(createDefaultSections()); setError(''); setFeedback('Susun atur asal dimuatkan dalam draf. Tekan Simpan untuk menerbitkannya.'); }}><RotateCcw size={16} /> Pulihkan susun atur asal</button>
        <button type="button" className="button admin-primary-button" disabled={busy || !ready} onClick={save}><Save size={16} /> {busy ? 'Menyimpan…' : 'Simpan & terbitkan susun atur'}</button>
      </div>
      {feedback && <div className="form-inline-success">{feedback}</div>}
      {error && <div className="form-inline-error" role="alert">{error}</div>}
      {!ready && <p className="admin-empty-small">Memuatkan konfigurasi muka hadapan…</p>}
    </section>
  </div>;
}
