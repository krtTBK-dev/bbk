'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Check, CheckCircle2, ChevronRight, Clock, FilePenLine, History, Image as ImageIcon, MessageSquareWarning, RotateCcw, Save, Send, ShieldCheck, XCircle } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import type { Article } from '@/lib/types';
import { articleStatusLabels, cx, formatDate } from '@/lib/utils';
import type { AdminModule } from './admin-shell';

function ReviewEditor({ article, onNavigate }: { article: Article; onNavigate: (module: AdminModule) => void }) {
  const { updateArticle, reviewArticle, reviews, settings, bureaus, categories } = useNewsroom();
  const [form, setForm] = useState({ title: article.title, summary: article.summary, body: article.body, category: article.category, heroImage: article.heroImage, imageCredit: article.imageCredit, sources: article.sources, publicSources: article.publicSources ?? '', additionalImages: article.additionalImages.join('\n'), lead: article.lead, editorPick: article.editorPick, specialReport: article.specialReport, photoStory: article.photoStory, sponsored: article.sponsored });
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'edit' | 'history'>('edit');
  const articleHistory = reviews.filter((review) => review.articleId === article.id);

  function update(key: string, value: string | boolean) { if (saving) return; setForm((current) => ({ ...current, [key]: value })); setFeedback(''); setError(''); }
  function patch() { return { ...form, additionalImages: form.additionalImages.split('\n').map((item) => item.trim()).filter(Boolean) }; }
  async function save() {
    if (saving) return;
    setSaving(true); setError(''); setFeedback('');
    try {
      if (await updateArticle(article.id, patch(), 'Penyuntingan tajuk, kandungan atau metadata disimpan oleh editor.')) {
        setFeedback('Suntingan disimpan dan direkodkan dalam sejarah editorial.');
      } else {
        setError('Suntingan tidak disimpan. Semak mesej backend di bahagian atas halaman.');
      }
    } catch {
      setError('Backend gagal menyimpan suntingan. Tiada kejayaan disahkan.');
    } finally {
      setSaving(false);
    }
  }
  async function decide(action: 'revision_requested' | 'approved' | 'rejected') {
    if (saving) return;
    if (action !== 'approved' && !note.trim()) { setError('Nyatakan arahan pembetulan atau alasan penolakan.'); return; }
    setSaving(true); setError(''); setFeedback('');
    try {
      if (!await reviewArticle(article.id, action, note.trim() || 'Laporan diluluskan untuk pengurusan penerbitan.', patch())) {
        setError('Keputusan atau kandungan semakan tidak disimpan. Semak mesej backend di bahagian atas halaman.');
        return;
      }
      setNote('');
      setFeedback(action === 'approved' ? 'Laporan diluluskan. Ia kini boleh diurus dalam Publication Manager.' : action === 'rejected' ? 'Laporan ditolak dan dipulangkan dengan alasan.' : 'Permintaan pembetulan dihantar kepada wartawan.');
    } catch {
      setError('Backend gagal menyimpan keputusan semakan. Tiada kejayaan disahkan.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="review-editor-panel">
      <div className="review-editor-top"><div><span className={cx('status-badge', article.status)}>{articleStatusLabels[article.status]}</span><span className="review-article-id">{article.id}</span></div><div className="review-editor-tabs"><button className={cx(tab === 'edit' && 'active')} onClick={() => setTab('edit')}><FilePenLine size={15} /> Sunting laporan</button><button className={cx(tab === 'history' && 'active')} onClick={() => setTab('history')}><History size={15} /> Sejarah ({articleHistory.length})</button></div></div>
      {feedback && <div className="form-inline-success"><CheckCircle2 size={17} />{feedback}</div>}
      {error && <div className="form-inline-error"><AlertCircle size={17} />{error}</div>}
      {tab === 'history' ? <div className="review-history"><div className="history-summary"><History size={25} /><div><h3>Rekod audit editorial</h3><p>Setiap tindakan disimpan dengan nama, masa dan catatan.</p></div></div>{articleHistory.map((review) => <div className="review-history-item" key={review.id}><span className="history-line" /><div><strong>{review.editorName}</strong><span className="review-action">{review.action.replaceAll('_', ' ')}</span><p>{review.note}</p><time>{formatDate(review.createdAt, true)}</time></div></div>)}{!articleHistory.length && <p>Tiada rekod semakan lagi.</p>}</div> : <>
        <div className="review-source-meta"><div><span>Wartawan</span><strong>{article.reporterName}</strong></div><div><span>Tarikh liputan</span><strong>{formatDate(article.coverageDate)}</strong></div><div><span>Kemas kini</span><strong>{formatDate(article.updatedAt, true)}</strong></div><div><span>Biro</span><strong>{bureaus.find((bureau) => bureau.id === article.bureauId)?.shortName ?? 'Tidak khusus'}</strong></div></div>
        <div className="review-edit-layout">
          <div className="review-edit-fields">
            <label>Tajuk utama<input value={form.title} onChange={(event) => update('title', event.target.value)} maxLength={180} /><small>{form.title.length}/180 aksara</small></label>
            <label>Subheadline / ringkasan<textarea rows={3} value={form.summary} onChange={(event) => update('summary', event.target.value)} maxLength={320} /></label>
            <label>Kandungan laporan<textarea className="review-body-input" rows={20} value={form.body} onChange={(event) => update('body', event.target.value)} /><small>{form.body.trim().split(/\s+/).length} patah perkataan</small></label>
            <label>Nota sumber dalaman / temu bual<textarea rows={4} value={form.sources} onChange={(event) => update('sources', event.target.value)} /><small>Nota dalaman. Tidak akan dipaparkan kepada pembaca.</small></label><label>Atribusi sumber awam<textarea rows={3} value={form.publicSources} onChange={(event) => update('publicSources', event.target.value)} placeholder="Masukkan rujukan yang telah diluluskan untuk paparan awam sahaja" /></label>
            <div className="review-decision-note"><MessageSquareWarning size={20} /><div><label>Nota semakan / arahan pembetulan<textarea rows={4} value={note} disabled={saving} onChange={(event) => { if (!saving) { setNote(event.target.value); setError(''); } }} placeholder="Wajib untuk meminta pembetulan atau menolak laporan…" /></label><small>Nota ini dipaparkan kepada wartawan dan disimpan dalam sejarah.</small></div></div>
          </div>
          <aside className="review-settings-rail">
            <section><h3>Penerbitan</h3><label>Kategori<select value={form.category} onChange={(event) => update('category', event.target.value)}>{categories.filter((category) => category.active !== false || category.slug === form.category).map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}</select></label><label className="toggle-field"><input type="checkbox" checked={form.lead} onChange={(event) => update('lead', event.target.checked)} /><span>Berita utama</span></label><label className="toggle-field"><input type="checkbox" checked={form.editorPick} onChange={(event) => update('editorPick', event.target.checked)} /><span>Pilihan editor</span></label><label className="toggle-field"><input type="checkbox" checked={form.specialReport} onChange={(event) => update('specialReport', event.target.checked)} /><span>Laporan khas</span></label><label className="toggle-field"><input type="checkbox" checked={form.photoStory} onChange={(event) => update('photoStory', event.target.checked)} /><span>Cerita foto</span></label><label className="toggle-field sponsored-toggle"><input type="checkbox" checked={form.sponsored} onChange={(event) => update('sponsored', event.target.checked)} /><span>Kandungan tajaan</span></label>{form.sponsored && <p className="sponsored-warning">Label tajaan akan dipaparkan pada artikel. Pastikan hubungan komersial telah disahkan.</p>}</section>
            <section><h3><ImageIcon size={16} aria-hidden="true" /> Gambar utama</h3><img className="review-image-preview" src={form.heroImage} alt="Pratonton gambar utama" /><label>Laluan / URL gambar<textarea rows={2} value={form.heroImage} onChange={(event) => update('heroImage', event.target.value)} /></label><label>Kredit gambar<input value={form.imageCredit} onChange={(event) => update('imageCredit', event.target.value)} /></label><label>Gambar tambahan<textarea rows={3} value={form.additionalImages} onChange={(event) => update('additionalImages', event.target.value)} placeholder="Satu laluan gambar setiap baris" /></label></section>
            <section className="editor-checklist"><h3><ShieldCheck size={16} /> Semakan akhir</h3><p>Fakta & nama disahkan</p><p>Hak jawapan dipertimbangkan</p><p>Privasi & gambar disemak</p><p>Kredit serta sumber lengkap</p></section>
          </aside>
        </div>
        <div className="review-action-bar"><button className="button admin-secondary-button" onClick={save} disabled={saving}><Save size={16} />{saving ? 'Menyimpan…' : 'Simpan suntingan'}</button><div className="review-decision-buttons">{!['approved', 'published', 'scheduled'].includes(article.status) && <><button className="button review-reject-button" onClick={() => decide('rejected')} disabled={saving}><XCircle size={16} /> Tolak dengan alasan</button><button className="button review-revision-button" onClick={() => decide('revision_requested')} disabled={saving}><RotateCcw size={16} /> Minta pembetulan</button><button className="button review-approve-button" onClick={() => decide('approved')} disabled={saving}><Check size={16} /> Luluskan</button></>}{['approved', 'scheduled'].includes(article.status) && <button className="button review-approve-button" onClick={() => onNavigate('publications')}>Urus penerbitan <ArrowRight size={16} /></button>}{article.status === 'published' && <Link className="button admin-secondary-button" href={`/berita/${article.slug}`} target="_blank">Lihat artikel <ArrowRight size={16} /></Link>}</div></div>
        <p className="review-decision-help">Meluluskan tidak menerbitkan artikel secara automatik. Editor perlu memilih “Terbitkan sekarang” atau menetapkan jadual dalam Publication Manager.</p>
      </>}
    </section>
  );
}

export function EditorialReview({ focusArticleId, onNavigate }: { focusArticleId?: string; onNavigate: (module: AdminModule) => void }) {
  const { articles, categories } = useNewsroom();
  const [filter, setFilter] = useState<'pending_review' | 'revision' | 'approved' | 'all'>('pending_review');
  const [selectedId, setSelectedId] = useState<string>();
  const effectiveFilter = focusArticleId ? 'all' : filter;
  const queue = useMemo(() => articles.filter((article) => effectiveFilter === 'all' ? true : article.status === effectiveFilter), [articles, effectiveFilter]);
  const selected = articles.find((article) => article.id === (focusArticleId ?? selectedId)) ?? queue[0];

  return (
    <div className="editorial-review-page">
      <div className="review-workspace-grid">
        <aside className="review-queue admin-panel">
          <div className="review-queue-head"><span className="eyebrow">BARISAN SEMAKAN</span><h2>Laporan wartawan</h2></div>
          <div className="review-queue-filters">{(['pending_review', 'revision', 'approved', 'all'] as const).map((status) => <button key={status} className={cx(effectiveFilter === status && 'active')} onClick={() => { setFilter(status); setSelectedId(undefined); }}>{status === 'all' ? 'Semua' : status === 'pending_review' ? 'Menunggu' : articleStatusLabels[status]}<span>{status === 'all' ? articles.length : articles.filter((article) => article.status === status).length}</span></button>)}</div>
          <div className="review-queue-list">{queue.map((article) => <button key={article.id} className={cx(selected?.id === article.id && 'active')} onClick={() => setSelectedId(article.id)}><img src={article.heroImage} alt="" /><div><span>{categories.find((category) => category.slug === article.category)?.name ?? article.category}</span><strong>{article.title}</strong><small>{article.reporterName} · {formatDate(article.updatedAt)}</small></div><ChevronRight size={16} /></button>)}{!queue.length && <div className="admin-empty-small"><CheckCircle2 size={27} /><p>Tiada laporan dalam status ini.</p></div>}</div>
        </aside>
        <div className="review-document admin-panel">{selected ? <ReviewEditor key={selected.id} article={selected} onNavigate={onNavigate} /> : <div className="admin-empty-state"><FilePenLine size={40} /><h3>Tiada laporan untuk disemak.</h3><p>Laporan yang dihantar wartawan akan muncul di sini.</p></div>}</div>
      </div>
    </div>
  );
}
