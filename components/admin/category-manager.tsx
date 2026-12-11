'use client';

import { useState } from 'react';
import { Check, Edit2, Plus, Save, ToggleLeft, ToggleRight, X } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { slugify, uid } from '@/lib/utils';
import type { NewsCategory } from '@/lib/types';

type FormValue = Pick<NewsCategory, 'id' | 'name' | 'slug' | 'description' | 'bureauId' | 'sortOrder' | 'active'>;
const emptyForm = (): FormValue => ({ id: '', name: '', slug: '', description: '', bureauId: '', sortOrder: 120, active: true });

export function CategoryManager() {
  const { categories, saveCategory, deactivateCategory } = useNewsroom();
  const [form, setForm] = useState<FormValue>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function edit(category: NewsCategory) {
    setForm({
      id: category.id, name: category.name, slug: category.slug, description: category.description,
      bureauId: category.bureauId ?? '', sortOrder: category.sortOrder ?? 0, active: category.active !== false,
    });
    setError(''); setNotice('');
  }

  function reset() { setForm(emptyForm()); setError(''); setNotice(''); }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    const slug = form.slug.trim() || slugify(form.name).slice(0, 80);
    const category: NewsCategory = {
      ...form, id: form.id || uid('category'), slug,
      name: form.name.trim(), description: form.description.trim(),
      bureauId: (form.bureauId ?? '').trim() || undefined, sortOrder: Number(form.sortOrder), active: form.active !== false,
    };
    const ok = await saveCategory(category);
    setBusy(false);
    if (!ok) { setError('Kategori tidak disimpan. Semak mesej backend di bahagian atas halaman, slug dan artikel sedia ada.'); return; }
    setNotice('Kategori disimpan ke PostgreSQL melalui API editorial.');
    setForm(emptyForm());
  }

  async function toggle(category: NewsCategory) {
    setBusy(true); setError(''); setNotice('');
    const ok = category.active === false
      ? await saveCategory({ ...category, active: true })
      : await deactivateCategory(category.id);
    setBusy(false);
    if (!ok) { setError('Status kategori tidak berubah. Kategori terakhir yang aktif tidak boleh dinyahaktifkan.'); return; }
    setNotice(category.active === false ? 'Kategori diaktifkan semula.' : 'Kategori dinyahaktifkan; rekod dan artikel lama dikekalkan.');
  }

  return <section className="admin-panel">
    <div className="admin-panel-head"><div><h2>Kategori editorial</h2><p>Kategori, slug dan status disimpan dalam PostgreSQL. Kategori dinyahaktifkan kekal untuk label artikel lama.</p></div></div>
    <form className="settings-page" onSubmit={submit}>
      <label>Nama kategori<input required maxLength={100} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
      <label>Slug URL<input required maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={form.slug} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} placeholder="contoh: berita-komuniti" /></label>
      <label htmlFor="bbk-category-description">Penerangan<textarea id="bbk-category-description" maxLength={300} rows={2} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label>
      <div className="form-two-columns">
        <label>ID biro (pilihan)<input maxLength={80} value={form.bureauId ?? ''} onChange={(event) => setForm((current) => ({ ...current, bureauId: event.target.value }))} /></label>
        <label>Susunan paparan<input type="number" min={0} max={10000} value={form.sortOrder ?? 0} onChange={(event) => setForm((current) => ({ ...current, sortOrder: Number(event.target.value) }))} /></label>
      </div>
      {error && <div className="form-inline-error" role="alert">{error}</div>}
      {notice && <div className="form-inline-success"><Check size={16} />{notice}</div>}
      <div className="admin-modal-footer">
        <button className="button admin-primary-button" disabled={busy} type="submit">{form.id ? <Save size={16} /> : <Plus size={16} />}{form.id ? 'Simpan kategori' : 'Tambah kategori'}</button>
        {form.id && <button className="button admin-secondary-button" disabled={busy} type="button" onClick={reset}><X size={16} /> Batal edit</button>}
      </div>
    </form>
    <div className="admin-panel-list">
      {categories.slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((category) => (
        <article className="admin-announcement-row" key={category.id}>
          <div><strong>{category.name}</strong><p>/{category.slug} · {category.active === false ? 'Tidak aktif' : 'Aktif'} · Susunan {category.sortOrder ?? 0}</p><small>{category.description}</small></div>
          <button type="button" className="button admin-secondary-button" disabled={busy} onClick={() => edit(category)} aria-label={`Edit ${category.name}`}><Edit2 size={15} /></button>
          <button type="button" className="button admin-secondary-button" disabled={busy} onClick={() => void toggle(category)} aria-label={`${category.active === false ? 'Aktifkan' : 'Nyahaktifkan'} ${category.name}`}>
            {category.active === false ? <ToggleLeft size={16} /> : <ToggleRight size={16} />}{category.active === false ? 'Aktifkan' : 'Nyahaktifkan'}
          </button>
        </article>
      ))}
    </div>
  </section>;
}
