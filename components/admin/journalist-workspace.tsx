'use client';

import { useCallback, useEffect, useState } from 'react';

type ArticleRow = { id: string; slug: string; status: string; payload: Record<string, unknown>; updated_at: string };
type Category = { id: string; slug: string; name: string; active: boolean };
type AssignmentRow = {
  id: string; title: string; reporterId: string; category: string; location: string;
  coverageDate: string; instructions: string; priority: string; status: string; updatedAt: string;
};
const assignmentStatusLabel: Record<string, string> = {
  new: 'Baharu', in_coverage: 'Dalam liputan', submitted: 'Dihantar kepada editor',
  pending_review: 'Menunggu semakan', revision: 'Pembetulan diperlukan',
  approved: 'Diluluskan', completed: 'Selesai', cancelled: 'Dibatalkan',
};

function slugify(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100);
}

export function JournalistWorkspace() {
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);\n  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [editingId, setEditingId] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    const [articleResponse, categoryResponse, assignmentResponse] = await Promise.all([
      fetch('/api/editorial/journalist/articles', { cache: 'no-store' }),
      fetch('/api/editorial/categories', { cache: 'no-store' }),
      fetch('/api/editorial/journalist/assignments', { cache: 'no-store' }),
    ]);
    const [articleData, categoryData, assignmentData] = await Promise.all([
      articleResponse.json(), categoryResponse.json(), assignmentResponse.json(),
    ]);
    if (!articleResponse.ok || !categoryResponse.ok || !assignmentResponse.ok) {
      throw new Error(articleData.error || categoryData.error || assignmentData.error || 'Backend tidak tersedia.');
    }
    setArticles(articleData.articles ?? []);
    setAssignments(assignmentData.assignments ?? []);
    const active = (categoryData.categories ?? []).filter((item: Category) => item.active);
    setCategories(active);
    setCategory((current) => current || active[0]?.slug || '');
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/editorial/journalist/articles', { cache: 'no-store' }),
      fetch('/api/editorial/categories', { cache: 'no-store' }),
      fetch('/api/editorial/journalist/assignments', { cache: 'no-store' }),
    ]).then(async ([articleResponse, categoryResponse, assignmentResponse]) => {
      const [articleData, categoryData, assignmentData] = await Promise.all([
        articleResponse.json(), categoryResponse.json(), assignmentResponse.json(),
      ]);
      if (!articleResponse.ok || !categoryResponse.ok || !assignmentResponse.ok) {
        throw new Error(articleData.error || categoryData.error || assignmentData.error || 'Backend tidak tersedia.');
      }
      if (active) {
        setArticles(articleData.articles ?? []);
        setAssignments(assignmentData.assignments ?? []);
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


  async function updateAssignment(id: string, status: 'in_coverage' | 'submitted') {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/editorial/journalist/assignments', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.code !== 'SAVED') throw new Error(data.error || 'Status tugasan tidak disimpan.');
      await refresh();
      setNotice(status === 'submitted' ? 'Status tugasan dihantar kepada editor untuk tindakan.' : 'Liputan ditandakan sedang berjalan.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Backend tidak mengesahkan status tugasan.');
    } finally {
      setBusy(false);
    }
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
    <header className="journalist-workspace-head"><div><span className="eyebrow">WARTAWAN</span><h1>Ruang kerja artikel</h1><p>Anda hanya boleh melihat dan mengubah artikel milik sendiri. Kelulusan dan penerbitan dilakukan oleh editor.</p></div><button className="button admin-primary-button" type="button" onClick={startNew}>Artikel baharu</button></header>
    {error && <p role="alert" className="form-inline-error">{error}</p>}{notice && <p role="status" className="form-inline-success">{notice}</p>}

    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Tugasan liputan saya</h2><p>Tugasan yang diagihkan Ketua Editor kepada akaun ini sahaja.</p></div></div>
      {assignments.length ? assignments.map((assignment) => <article key={assignment.id} className="team-member-row">
        <div><strong>{assignment.title}</strong><p>{assignment.location} · {assignment.coverageDate} · {assignment.priority.toUpperCase()}</p><small>{assignment.category} · {assignmentStatusLabel[assignment.status] ?? assignment.status}</small>{assignment.instructions && <p>{assignment.instructions}</p>}</div>
        <div className="team-member-actions">
          {['new','in_coverage','revision'].includes(assignment.status) && <select aria-label={'Status tugasan '+assignment.title} disabled={busy} value={assignment.status} onChange={(event) => {
            if (event.target.value === 'in_coverage' || event.target.value === 'submitted') void updateAssignment(assignment.id, event.target.value);
          }}>
            {assignment.status === 'new' && <option value="new">Baharu</option>}
            {assignment.status === 'revision' && <option value="revision">Pembetulan diperlukan</option>}
            {assignment.status === 'in_coverage' && <option value="in_coverage">Dalam liputan</option>}
            {assignment.status !== 'in_coverage' && <option value="in_coverage">Dalam liputan</option>}
            <option value="submitted">Hantar kepada editor</option>
          </select>}
        </div>
      </article>) : <p className="admin-empty-small">Belum ada tugasan diagihkan kepada akaun ini.</p>}
    </section>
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
