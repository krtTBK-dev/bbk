'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { signOutAction } from '@/app/auth/actions';

type ArticleRow = { id: string; slug: string; status: string; payload: Record<string, unknown>; updated_at: string };
type Category = { id: string; slug: string; name: string; active: boolean };

function slugify(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100);
}

export function JournalistWorkspace() {
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editingId, setEditingId] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    const [articleResponse, categoryResponse] = await Promise.all([
      fetch('/api/editorial/journalist/articles', { cache: 'no-store' }),
      fetch('/api/editorial/categories', { cache: 'no-store' }),
    ]);
    const [articleData, categoryData] = await Promise.all([articleResponse.json(), categoryResponse.json()]);
    if (!articleResponse.ok || !categoryResponse.ok) throw new Error(articleData.error || categoryData.error || 'Backend tidak tersedia.');
    setArticles(articleData.articles ?? []);
    const active = (categoryData.categories ?? []).filter((item: Category) => item.active);
    setCategories(active);
    setCategory((current) => current || active[0]?.slug || '');
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/editorial/journalist/articles', { cache: 'no-store' }),
      fetch('/api/editorial/categories', { cache: 'no-store' }),
    ]).then(async ([articleResponse, categoryResponse]) => {
      const [articleData, categoryData] = await Promise.all([articleResponse.json(), categoryResponse.json()]);
      if (!articleResponse.ok || !categoryResponse.ok) throw new Error(articleData.error || categoryData.error || 'Backend tidak tersedia.');
      if (active) {
        setArticles(articleData.articles ?? []);
        const activeCategories = (categoryData.categories ?? []).filter((item: Category) => item.active);
        setCategories(activeCategories);
        setCategory((current) => current || activeCategories[0]?.slug || '');
      }
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Backend tidak tersedia.'); });
    return () => { active = false; };
  }, []);

  function startNew() {
    setEditingId(`journalist-${crypto.randomUUID()}`); setTitle(''); setSummary(''); setBody(''); setError(''); setNotice('');
  }
  function edit(row: ArticleRow) {
    setEditingId(row.id); setTitle(String(row.payload.title ?? '')); setSummary(String(row.payload.summary ?? ''));
    setBody(String(row.payload.body ?? '')); setCategory(String(row.payload.category ?? categories[0]?.slug ?? '')); setError(''); setNotice('');
  }

  async function removeArticle(articleId: string) {
    const note = window.prompt('Sebab pemadaman draf ini?');
    if (!note?.trim() || !window.confirm('Padam draf ini secara arkib? Artikel yang dihantar untuk semakan atau diterbitkan tidak boleh dipadam oleh wartawan.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/editorial/journalist/articles', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ articleId, note }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Artikel tidak dapat dipadam.');
      if (editingId === articleId) setEditingId('');
      setNotice('Draf diarkibkan dan tindakan direkodkan.');
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Backend tidak dapat mengesahkan pemadaman.'); }
    finally { setBusy(false); }
  }

  async function save(action: 'save_draft' | 'submit') {
    setBusy(true); setError(''); setNotice('');
    const id = editingId || `journalist-${crypto.randomUUID()}`;
    const slug = slugify(title) || id.toLowerCase();
    const article = { id, slug, title: title.trim(), summary: summary.trim(), body, category };
    try {
      const response = await fetch('/api/editorial/journalist/articles', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ article, action }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Artikel tidak disimpan.');
      setEditingId(String(data.article.id));
      setNotice(action === 'submit' ? 'Artikel dihantar untuk semakan editor. Anda tidak boleh menerbitkannya sendiri.' : 'Draf disimpan dalam akaun anda.');
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Backend tidak dapat mengesahkan simpanan.'); }
    finally { setBusy(false); }
  }

  return <div className="journalist-workspace">
    <header className="journalist-workspace-head"><div><span className="eyebrow">WARTAWAN</span><h1>Ruang kerja artikel</h1><p>Anda hanya boleh melihat dan mengubah artikel milik sendiri. Kelulusan dan penerbitan dilakukan oleh editor.</p><div className="journalist-session-actions"><Link href="/">Lihat portal awam</Link><form action={signOutAction}><button className="button admin-secondary-button" type="submit">Log keluar</button></form></div></div><button className="button admin-primary-button" type="button" onClick={startNew}>Artikel baharu</button></header>
    {error && <p role="alert" className="form-inline-error">{error}</p>}{notice && <p role="status" className="form-inline-success">{notice}</p>}
    {editingId && <section className="admin-panel journalist-article-form">
      <h2>{articles.some((row) => row.id === editingId) ? 'Sunting draf' : 'Draf baharu'}</h2>
      <label>Tajuk<input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label>Kategori<select required value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select></label>
      <label>Ringkasan<textarea rows={3} maxLength={320} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
      <label>Kandungan<textarea rows={12} required value={body} onChange={(event) => setBody(event.target.value)} /></label>
      <div className="journalist-form-actions"><button className="button admin-primary-button" type="button" disabled={busy || !title.trim() || !category} onClick={() => void save('save_draft')}>{busy ? 'Menyimpan…' : 'Simpan draf'}</button><button className="button review-approve-button" type="button" disabled={busy || !title.trim() || !body.trim() || !category} onClick={() => void save('submit')}>{busy ? 'Menghantar…' : 'Hantar untuk semakan'}</button><button className="button admin-secondary-button" type="button" disabled={busy} onClick={() => setEditingId('')}>Tutup</button></div>
    </section>}
    <section className="admin-panel"><div className="admin-panel-head"><div><h2>Artikel saya</h2><p>Senarai dipagari oleh RLS dan penapis pemilik dalam pangkalan data.</p></div></div>
      {articles.map((row) => <article key={row.id} className="team-member-row"><div><strong>{String(row.payload.title ?? row.slug)}</strong><p>{row.status} · Dikemas kini {new Date(row.updated_at).toLocaleDateString('ms-MY')}</p></div><div className="team-member-actions">{['draft','revision'].includes(row.status) && <><button className="button admin-secondary-button" type="button" disabled={busy} onClick={() => edit(row)}>Sunting</button><button className="button review-reject-button" type="button" disabled={busy} onClick={() => void removeArticle(row.id)}>Padam draf</button></>}</div></article>)}
      {!articles.length && <p className="admin-empty-small">Belum ada draf. Mulakan dengan artikel baharu.</p>}
    </section>
  </div>;
}
