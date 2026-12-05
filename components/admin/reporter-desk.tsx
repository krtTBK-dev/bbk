'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, CalendarDays, Camera, CheckCircle2, ClipboardList, FileEdit, FileText, ImagePlus, MapPin, Save, Send, Upload, Video } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { categories } from '@/lib/data';
import type { Article, ArticleInput, Assignment } from '@/lib/types';
import { articleStatusLabels, assignmentStatusLabels, cx, formatDate, getCategoryName } from '@/lib/utils';

function ReportForm({ assignment, article, reporterId, onSaved }: { assignment?: Assignment; article?: Article; reporterId: string; onSaved: (id: string) => void }) {
  const { saveReport, updateAssignmentStatus } = useNewsroom();
  const [form, setForm] = useState<ArticleInput>({
    title: article?.title ?? (assignment ? '' : ''), summary: article?.summary ?? '', body: article?.body ?? '',
    category: article?.category ?? assignment?.category ?? 'berita-komuniti', bureauId: article?.bureauId ?? assignment?.bureauId,
    heroImage: article?.heroImage ?? '/images/ruang-komuniti.jpg', imageCredit: article?.imageCredit ?? '', coverageDate: article?.coverageDate ?? assignment?.coverageDate?.slice(0, 10) ?? '',
    sources: article?.sources ?? '', videoUrl: article?.videoUrl ?? '', assignmentId: assignment?.id ?? article?.assignmentId,
  });
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  function update(key: keyof ArticleInput, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
    setFeedback(''); setError('');
  }

  function uploadImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Fail mesti berformat gambar.'); return; }
    if (file.size > 800 * 1024) { setError('Had demo ialah 800 KB bagi setiap gambar. Kecilkan fail sebelum memuat naik.'); return; }
    const reader = new FileReader();
    reader.onload = () => { update('heroImage', String(reader.result)); setFeedback(`Gambar ${file.name} dimuatkan secara tempatan.`); };
    reader.onerror = () => setError('Gambar tidak dapat dibaca.');
    reader.readAsDataURL(file);
  }

  function save(submit: boolean) {
    if (!form.title.trim()) { setError('Masukkan sekurang-kurangnya tajuk untuk menyimpan draf.'); return; }
    if (submit && (!form.summary.trim() || !form.body.trim() || !form.sources.trim() || !form.imageCredit.trim() || !form.coverageDate)) {
      setError('Lengkapkan ringkasan, kandungan, tarikh liputan, sumber dan kredit gambar sebelum menghantar.'); return;
    }
    const id = saveReport(form, reporterId, submit, article?.id);
    setFeedback(submit ? 'Laporan dihantar kepada editor untuk semakan.' : 'Draf disimpan dalam pelayar ini.');
    onSaved(id);
    if (submit && assignment) updateAssignmentStatus(assignment.id, 'pending_review');
  }

  return (
    <form className="report-editor" onSubmit={(event) => { event.preventDefault(); save(true); }}>
      <div className="report-editor-head"><div><span className="eyebrow">REPORTER SUBMISSION</span><h2>{article ? 'Sunting laporan' : 'Tulis laporan'}</h2></div><span className={cx('status-badge', article?.status ?? 'draft')}>{article ? articleStatusLabels[article.status] : 'Draf baharu'}</span></div>
      {assignment && <div className="linked-assignment"><ClipboardList size={19} /><div><strong>{assignment.title}</strong><p>{assignment.instructions}</p><span><MapPin size={12} /> {assignment.location} · <CalendarDays size={12} /> {formatDate(assignment.coverageDate, true)}</span></div></div>}
      {article?.status === 'revision' && article.reviewNote && <div className="revision-instruction"><AlertCircle size={19} /><div><strong>Pembetulan diminta editor</strong><p>{article.reviewNote}</p></div></div>}
      {feedback && <div className="form-inline-success"><CheckCircle2 size={17} />{feedback}</div>}
      {error && <div className="form-inline-error"><AlertCircle size={17} />{error}</div>}
      <label>Tajuk laporan<input value={form.title} onChange={(event) => update('title', event.target.value)} placeholder="Tajuk yang jelas, tepat dan tidak sensasi" maxLength={180} /><small>{form.title.length}/180 aksara · Editor boleh menyunting tajuk.</small></label>
      <label>Ringkasan / subheadline<textarea value={form.summary} onChange={(event) => update('summary', event.target.value)} rows={3} placeholder="Ringkasan yang menerangkan nilai berita kepada pembaca" maxLength={320} /><small>{form.summary.length}/320 aksara</small></label>
      <label>Kandungan laporan<textarea className="report-body-input" value={form.body} onChange={(event) => update('body', event.target.value)} rows={15} placeholder={'Perenggan pembuka menjawab maklumat utama.\n\nGunakan perenggan baharu untuk setiap bahagian laporan.\n\nMasukkan petikan dan maklumat sumber dengan tepat.'} /><small>{form.body.trim() ? form.body.trim().split(/\s+/).length : 0} patah perkataan · Pisahkan perenggan dengan satu baris kosong.</small></label>
      <div className="admin-form-grid"><label>Kategori<select value={form.category} onChange={(event) => update('category', event.target.value)}>{categories.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}</select></label><label>Biro berkaitan<input value={getCategoryName(form.category)} readOnly aria-label="Bidang liputan" /></label><label>Tarikh liputan<input type="date" value={form.coverageDate} onChange={(event) => update('coverageDate', event.target.value)} /></label><label>Pautan video (pilihan)<input type="url" value={form.videoUrl} onChange={(event) => update('videoUrl', event.target.value)} placeholder="https://…" /></label></div>
      <div className="report-media-section"><div className="report-media-preview"><img src={form.heroImage} alt="Pratonton gambar utama" /><span>Gambar utama</span></div><div className="report-media-controls"><label className="upload-button"><ImagePlus size={17} /> Pilih gambar utama<input type="file" accept="image/*" onChange={uploadImage} /></label><p>JPG, PNG atau WebP · maksimum 800 KB untuk demo localStorage.</p><label>Kredit gambar / jurugambar<input value={form.imageCredit} onChange={(event) => update('imageCredit', event.target.value)} placeholder="Nama jurugambar atau sumber imej" /></label><small><Upload size={13} /> Gambar disimpan sebagai data tempatan, bukan Supabase Storage.</small></div></div>
      <label>Sumber maklumat & temu bual<textarea value={form.sources} onChange={(event) => update('sources', event.target.value)} rows={4} placeholder="Nama sumber, jawatan, tarikh temu bual, dokumen rujukan dan nota pengesahan. Lindungi identiti jika perlu." /><small>Maklumat ini membantu editor menilai pengesahan. Jangan masukkan data peribadi yang tidak diperlukan.</small></label>
      <div className="submission-checklist"><strong>Sebelum menghantar</strong><span>✓ Fakta dan ejaan nama disemak</span><span>✓ Kebenaran gambar dipertimbangkan</span><span>✓ Dakwaan mempunyai sumber</span><span>✓ Tiada butiran peribadi berlebihan</span></div>
      <div className="report-editor-actions"><button type="button" className="button admin-secondary-button" onClick={() => save(false)}><Save size={16} /> Simpan draf</button><button type="submit" className="button admin-primary-button"><Send size={16} /> Hantar kepada editor</button></div>
      <p className="reporter-permission-note">Wartawan tidak boleh menerbitkan artikel. Laporan yang dihantar akan berstatus “Menunggu semakan editor”.</p>
    </form>
  );
}

export function ReporterDesk() {
  const { activeReporterId, reporters, assignments, articles, updateAssignmentStatus } = useNewsroom();
  const reporter = reporters.find((item) => item.id === activeReporterId);
  const ownAssignments = useMemo(() => assignments.filter((item) => item.reporterId === activeReporterId), [assignments, activeReporterId]);
  const ownArticles = useMemo(() => articles.filter((item) => item.reporterId === activeReporterId), [articles, activeReporterId]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>();
  const [editingArticleId, setEditingArticleId] = useState<string>();
  const selectedAssignment = assignments.find((item) => item.id === selectedAssignmentId);
  const editingArticle = articles.find((item) => item.id === editingArticleId) ?? (selectedAssignment?.articleId ? articles.find((item) => item.id === selectedAssignment.articleId) : undefined);
  const editableArticle = editingArticle && ['draft', 'revision', 'in_coverage'].includes(editingArticle.status) ? editingArticle : undefined;

  function selectAssignment(id: string) {
    const assignment = assignments.find((item) => item.id === id);
    setSelectedAssignmentId(id);
    setEditingArticleId(assignment?.articleId);
    document.getElementById('report-workspace')?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className="reporter-desk-page">
      <div className="admin-welcome"><div><span className="admin-date">RUANG KERJA WARTAWAN</span><h2>Selamat bertugas, {reporter?.name}.</h2><p>Semak arahan, lengkapkan bahan dan hantar laporan untuk semakan editor.</p></div><button className="button admin-primary-button" onClick={() => { setSelectedAssignmentId(undefined); setEditingArticleId(undefined); }}><FileEdit size={17} /> Laporan bebas</button></div>
      <div className="reporter-stat-row"><div><ClipboardList /><span>Tugasan aktif<strong>{ownAssignments.filter((item) => ['new', 'in_coverage', 'revision'].includes(item.status)).length}</strong></span></div><div><FileText /><span>Draf & pembetulan<strong>{ownArticles.filter((item) => ['draft', 'revision'].includes(item.status)).length}</strong></span></div><div><Send /><span>Dalam semakan<strong>{ownArticles.filter((item) => item.status === 'pending_review').length}</strong></span></div><div><CheckCircle2 /><span>Diterbitkan<strong>{ownArticles.filter((item) => item.status === 'published').length}</strong></span></div></div>
      <div className="reporter-desk-grid">
        <section className="admin-panel reporter-assignments"><div className="admin-panel-head"><div><h3>Tugasan saya</h3><p>{ownAssignments.length} tugasan direkodkan.</p></div></div>{ownAssignments.map((assignment) => <article className={cx('reporter-assignment-card', selectedAssignmentId === assignment.id && 'selected')} key={assignment.id}><div className="assignment-card-top"><span className={cx('priority-badge', assignment.priority)}>{assignment.priority === 'urgent' ? 'Segera' : assignment.priority === 'high' ? 'Tinggi' : 'Biasa'}</span><span className={cx('status-badge', assignment.status)}>{assignmentStatusLabels[assignment.status]}</span></div><h4>{assignment.title}</h4><p><CalendarDays size={13} /> {formatDate(assignment.coverageDate, true)}</p><p><MapPin size={13} /> {assignment.location}</p><span className="assignment-category">{getCategoryName(assignment.category)}</span><div className="assignment-card-actions">{assignment.status === 'new' && <button onClick={() => updateAssignmentStatus(assignment.id, 'in_coverage')}>Mula liputan</button>}<button onClick={() => selectAssignment(assignment.id)}>{assignment.articleId ? 'Buka laporan' : 'Tulis laporan'} <ArrowRight size={14} /></button></div></article>)}{!ownAssignments.length && <div className="admin-empty-state"><ClipboardList size={35} /><h3>Tiada tugasan lagi.</h3><p>Editor akan menetapkan tugasan kepada akaun anda.</p></div>}</section>
        <section className="admin-panel reporter-submissions"><div className="admin-panel-head"><div><h3>Laporan saya</h3><p>Status penghantaran dan semakan.</p></div></div>{ownArticles.map((article) => <article className="reporter-submission-row" key={article.id}><img src={article.heroImage} alt="" /><div><span className={cx('status-badge', article.status)}>{articleStatusLabels[article.status]}</span><h4>{article.title}</h4><p>{getCategoryName(article.category)} · {formatDate(article.updatedAt, true)}</p>{article.status === 'revision' && article.reviewNote && <small>Nota: {article.reviewNote}</small>}</div>{['draft', 'revision'].includes(article.status) ? <button onClick={() => { setEditingArticleId(article.id); setSelectedAssignmentId(article.assignmentId); }}>Sunting <ArrowRight size={13} /></button> : <span className="read-only-label">{article.status === 'published' ? 'Diterbitkan' : 'Baca sahaja'}</span>}</article>)}{!ownArticles.length && <div className="admin-empty-state"><FileText size={35} /><p>Belum ada laporan.</p></div>}</section>
      </div>
      <section className="admin-panel report-workspace" id="report-workspace"><ReportForm key={`${selectedAssignmentId ?? 'free'}-${editingArticleId ?? 'new'}-${editableArticle?.updatedAt ?? ''}`} assignment={selectedAssignment} article={editableArticle} reporterId={activeReporterId} onSaved={(id) => setEditingArticleId(id)} /></section>
    </div>
  );
}
