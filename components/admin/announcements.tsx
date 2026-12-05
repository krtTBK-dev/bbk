'use client';

import { useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Megaphone, Plus, Trash2 } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { cx, formatDate } from '@/lib/utils';

export function AnnouncementManager() {
  const { announcements, publishedArticles, addAnnouncement, toggleAnnouncement, deleteAnnouncement } = useNewsroom();
  const [text, setText] = useState('');
  const [priority, setPriority] = useState<'important' | 'urgent'>('important');
  const [articleSlug, setArticleSlug] = useState('');
  const [feedback, setFeedback] = useState('');

  function submit(event: React.FormEvent) {
    event.preventDefault();
    addAnnouncement({ text, priority, articleSlug: articleSlug || undefined });
    setText(''); setArticleSlug(''); setPriority('important'); setFeedback('Pengumuman disimpan dan diaktifkan pada peranti ini.');
    window.setTimeout(() => setFeedback(''), 3500);
  }

  return (
    <div className="announcements-page">
      <div className="announcement-info"><Megaphone size={21} /><div><strong>Dikawal sepenuhnya oleh editor</strong><p>Bar pengumuman tidak bergerak atau bertukar secara automatik. Pembaca menggunakan butang sebelum/seterusnya untuk melihat mesej lain.</p></div></div>
      {feedback && <div className="admin-toast"><CheckCircle2 size={17} />{feedback}</div>}
      <div className="announcement-grid">
        <form className="admin-panel announcement-form" onSubmit={submit}><div className="admin-panel-head"><div><h3>Cipta pengumuman</h3><p>Hanya maklumat yang telah diluluskan editor.</p></div></div><label>Teks pengumuman<textarea rows={5} value={text} onChange={(event) => setText(event.target.value)} placeholder="Maklumat penting yang perlu diketahui pembaca…" required maxLength={240} /><small>{text.length}/240 aksara</small></label><label>Tahap kepentingan<select value={priority} onChange={(event) => setPriority(event.target.value as 'important' | 'urgent')}><option value="important">Pengumuman biasa</option><option value="urgent">Penting / segera</option></select></label><label>Pautan artikel (pilihan)<select value={articleSlug} onChange={(event) => setArticleSlug(event.target.value)}><option value="">Tiada pautan</option>{publishedArticles.map((article) => <option key={article.id} value={article.slug}>{article.title}</option>)}</select></label><div className="local-form-warning"><AlertCircle size={17} /><p>Pengumuman disiarkan serta-merta pada portal yang berkongsi localStorage ini, bukan kepada peranti pembaca lain.</p></div><button className="button admin-primary-button" type="submit"><Plus size={16} /> Simpan & aktifkan</button></form>
        <section className="admin-panel announcement-preview"><div className="admin-panel-head"><div><h3>Pratonton paparan</h3><p>Kawalan manual pada bar pembaca.</p></div></div><div className={cx('preview-breaking-bar', priority === 'urgent' && 'urgent')}><span>{priority === 'urgent' ? 'PENTING' : 'PENGUMUMAN'}</span><p>{text || 'Teks pengumuman akan muncul di sini.'}</p><div><ChevronLeft size={15} /><ChevronRight size={15} /></div></div><small>Pratonton ini tidak auto-slider dan tidak menggunakan animasi ticker.</small></section>
      </div>
      <section className="admin-panel announcement-list"><div className="admin-panel-head"><div><h3>Senarai pengumuman</h3><p>{announcements.filter((item) => item.active).length} aktif · {announcements.length} keseluruhan</p></div></div>{announcements.map((announcement) => <article key={announcement.id}><div className={cx('announcement-priority-marker', announcement.priority)} /><div className="announcement-list-copy"><span>{announcement.priority === 'urgent' ? 'Penting' : 'Pengumuman'} · {formatDate(announcement.createdAt, true)}</span><p>{announcement.text}</p>{announcement.articleSlug && <small>Dipautkan ke: {announcement.articleSlug}</small>}</div><label className="switch-control"><input type="checkbox" checked={announcement.active} onChange={() => toggleAnnouncement(announcement.id)} /><span /><b>{announcement.active ? 'Aktif' : 'Tidak aktif'}</b></label><button className="icon-danger-button" onClick={() => { if (window.confirm('Padam pengumuman ini? Tindakan tidak boleh diundur.')) deleteAnnouncement(announcement.id); }} aria-label="Padam pengumuman"><Trash2 size={17} /></button></article>)}{!announcements.length && <div className="admin-empty-state"><Megaphone size={37} /><p>Tiada pengumuman.</p></div>}</section>
    </div>
  );
}
