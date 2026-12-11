'use client';

import { useState } from 'react';
import { Check, Megaphone, Save, Trash2 } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { formatDate } from '@/lib/utils';
import { CategoryManager } from './category-manager';

export function SiteContentManager({ view = 'all' }: { view?: 'all' | 'announcements' | 'settings' }) {
  const { announcements, settings, articles, addAnnouncement, toggleAnnouncement, deleteAnnouncement, updateSettings } = useNewsroom();
  const [form, setForm] = useState<Partial<typeof settings>>({});
  const [text, setText] = useState('');
  const [priority, setPriority] = useState<'important' | 'urgent'>('important');
  const [articleSlug, setArticleSlug] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);


  async function saveSettings(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setFeedback('');
    const ok = await updateSettings(form);
    setBusy(false);
    if (ok) setFeedback('Tetapan penerbitan disimpan dalam Supabase.');
    else setError('Tetapan tidak disimpan. Semak mesej backend di bahagian atas halaman.');
  }

  async function createAnnouncement(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setFeedback('');
    const ok = await addAnnouncement({ text: text.trim(), priority, articleSlug: articleSlug || undefined });
    setBusy(false);
    if (!ok) { setError('Pengumuman tidak disimpan. Semak mesej backend di bahagian atas halaman.'); return; }
    setText(''); setArticleSlug(''); setFeedback('Pengumuman disimpan dalam Supabase.');
  }

  return <div className="site-content-manager">
    {view !== 'announcements' && <>
    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Tetapan penerbitan</h2><p>Nilai ini disimpan merentas sesi dan peranti dalam Supabase.</p></div></div>
      <form className="settings-page" onSubmit={saveSettings}>
        <label>Nama editor paparan<input maxLength={120} value={form.editorName ?? settings.editorName} onChange={(event) => setForm((current) => ({ ...current, editorName: event.target.value }))} /></label>
        <label>E-mel hubungan<input type="email" maxLength={254} value={form.contactEmail ?? settings.contactEmail} onChange={(event) => setForm((current) => ({ ...current, contactEmail: event.target.value }))} /></label>
        <label>Facebook URL HTTPS<input type="url" value={form.facebookUrl ?? settings.facebookUrl} onChange={(event) => setForm((current) => ({ ...current, facebookUrl: event.target.value }))} /></label>
        <label>Instagram URL HTTPS<input type="url" value={form.instagramUrl ?? settings.instagramUrl} onChange={(event) => setForm((current) => ({ ...current, instagramUrl: event.target.value }))} /></label>
        <label>WhatsApp URL HTTPS<input type="url" value={form.whatsappUrl ?? settings.whatsappUrl} onChange={(event) => setForm((current) => ({ ...current, whatsappUrl: event.target.value }))} /></label>
        <p className="settings-footnote">Pengesahan organisasi bukan tetapan editorial dan tidak boleh diubah dari panel ini. Simpan hanya URL HTTPS yang telah disahkan.</p>
        <button className="button admin-primary-button" disabled={busy} type="submit"><Save size={16} /> Simpan tetapan</button>
      </form>
    </section>

    <CategoryManager />
    </>}

    {view !== 'settings' && <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Pengumuman portal</h2><p>Pengumuman aktif dipaparkan kepada pembaca; statusnya disegerakkan daripada PostgreSQL.</p></div><Megaphone size={20} /></div>
      <form className="settings-page" onSubmit={createAnnouncement}>
        <label htmlFor="bbk-announcement-text">Teks pengumuman<textarea id="bbk-announcement-text" required maxLength={500} rows={3} value={text} onChange={(event) => setText(event.target.value)} /></label>
        <label htmlFor="bbk-announcement-priority">Keutamaan<select id="bbk-announcement-priority" value={priority} onChange={(event) => setPriority(event.target.value as 'important' | 'urgent')}><option value="important">Penting</option><option value="urgent">Segera</option></select></label>
        <label htmlFor="bbk-announcement-article">Pautan artikel pilihan (pilihan)<select id="bbk-announcement-article" value={articleSlug} onChange={(event) => setArticleSlug(event.target.value)}><option value="">Tiada pautan artikel</option>{articles.filter((article) => article.status === 'published').map((article) => <option key={article.id} value={article.slug}>{article.title}</option>)}</select></label>
        <button className="button admin-primary-button" disabled={busy} type="submit"><Megaphone size={16} /> Tambah pengumuman</button>
      </form>
      <div className="admin-panel-list">{announcements.map((item) => <article key={item.id} className="admin-announcement-row"><div><strong>{item.text}</strong><p>{item.priority === 'urgent' ? 'Segera' : 'Penting'} · {formatDate(item.createdAt, true)} · {item.active ? 'Aktif' : 'Disembunyikan'}</p></div><button className="button admin-secondary-button" disabled={busy} onClick={async () => { setBusy(true); setError(''); setFeedback(''); try { const ok = await toggleAnnouncement(item.id); if (ok) setFeedback(item.active ? 'Pengumuman disembunyikan dan perubahan disimpan.' : 'Pengumuman diaktifkan dan perubahan disimpan.'); else setError('Pengumuman gagal dikemas kini. Semak mesej backend di bahagian atas halaman.'); } catch { setError('Backend gagal mengemas kini pengumuman. Tiada kejayaan disahkan.'); } finally { setBusy(false); } }} type="button">{item.active ? 'Sembunyikan' : 'Aktifkan'}</button><button className="button review-reject-button" disabled={busy} onClick={async () => { setBusy(true); setError(''); setFeedback(''); try { const ok = await deleteAnnouncement(item.id); if (ok) setFeedback('Pengumuman dipadam daripada kandungan portal backend.'); else setError('Pengumuman gagal dipadam. Semak mesej backend di bahagian atas halaman.'); } catch { setError('Backend gagal memadam pengumuman. Tiada kejayaan disahkan.'); } finally { setBusy(false); } }} type="button" aria-label="Padam pengumuman"><Trash2 size={15} /></button></article>)}{!announcements.length && <p className="admin-empty-small">Tiada pengumuman tersimpan.</p>}</div>
      {feedback && <div className="form-inline-success"><Check size={16} />{feedback}</div>}
      {error && <div className="form-inline-error" role="alert">{error}</div>}
    </section>}
  </div>;
}
