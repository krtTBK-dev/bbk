'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, ClipboardList, Filter, MapPin, Plus, Search, UserRound, X } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { categories } from '@/lib/data';
import type { AssignmentStatus } from '@/lib/types';
import { assignmentStatusLabels, cx, formatDate, getCategoryName } from '@/lib/utils';

const emptyForm = { title: '', reporterId: 'reporter-1', category: 'berita-komuniti', bureauId: '', location: '', coverageDate: '', instructions: '', priority: 'normal' as 'normal' | 'high' | 'urgent' };

export function AssignmentDesk({ onOpenArticle }: { onOpenArticle: (articleId: string) => void }) {
  const { assignments, reporters, bureaus, createAssignment, updateAssignmentStatus } = useNewsroom();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [reporter, setReporter] = useState('all');
  const [created, setCreated] = useState(false);

  const filtered = useMemo(() => assignments.filter((assignment) => {
    if (status !== 'all' && assignment.status !== status) return false;
    if (reporter !== 'all' && assignment.reporterId !== reporter) return false;
    if (query && !`${assignment.title} ${assignment.location} ${assignment.instructions}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  }), [assignments, query, status, reporter]);

  function update(key: string, value: string) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'category') next.bureauId = categories.find((category) => category.slug === value)?.bureauId ?? '';
      return next;
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    createAssignment(form);
    setForm(emptyForm);
    setModalOpen(false);
    setCreated(true);
    window.setTimeout(() => setCreated(false), 3000);
  }

  return (
    <div className="assignments-page">
      <div className="admin-section-actions"><div className="assignment-summary"><span><strong>{assignments.length}</strong> jumlah tugasan</span><span><strong>{assignments.filter((item) => ['new', 'in_coverage', 'revision'].includes(item.status)).length}</strong> aktif</span><span><strong>{assignments.filter((item) => item.priority === 'urgent' && !['completed', 'cancelled'].includes(item.status)).length}</strong> segera</span></div><button className="button admin-primary-button" onClick={() => setModalOpen(true)}><Plus size={17} /> Cipta tugasan</button></div>
      {created && <div className="admin-toast"><CheckCircle2 size={17} /> Tugasan baharu disimpan dalam storan tempatan.</div>}
      <section className="admin-panel assignment-list-panel">
        <div className="admin-filter-bar"><div className="admin-search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari tugasan, lokasi atau arahan…" /></div><div className="admin-filter-select"><Filter size={15} /><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Semua status</option>{Object.entries(assignmentStatusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div><select value={reporter} onChange={(event) => setReporter(event.target.value)}><option value="all">Semua wartawan</option>{reporters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div className="admin-table-wrap"><table className="admin-table assignment-table"><thead><tr><th>Tugasan liputan</th><th>Wartawan / bidang</th><th>Tarikh & lokasi</th><th>Keutamaan</th><th>Status</th><th><span className="sr-only">Tindakan</span></th></tr></thead><tbody>{filtered.map((assignment) => { const assignedReporter = reporters.find((item) => item.id === assignment.reporterId); return <tr key={assignment.id}><td><div className="assignment-title-cell"><span className={cx('priority-marker', assignment.priority)} /><div><strong>{assignment.title}</strong><p>{assignment.instructions}</p><small>ID {assignment.id.slice(0, 18)}</small></div></div></td><td><div className="table-person"><UserRound size={15} /><strong>{assignedReporter?.name ?? 'Tidak ditetapkan'}</strong></div><span className="table-subtext">{getCategoryName(assignment.category)}</span></td><td><div className="table-date"><CalendarDays size={14} />{formatDate(assignment.coverageDate, true)}</div><span className="table-subtext"><MapPin size={12} /> {assignment.location}</span></td><td><span className={cx('priority-badge', assignment.priority)}>{assignment.priority === 'urgent' ? 'Segera' : assignment.priority === 'high' ? 'Tinggi' : 'Biasa'}</span></td><td><select className={cx('status-select', assignment.status)} value={assignment.status} onChange={(event) => updateAssignmentStatus(assignment.id, event.target.value as AssignmentStatus)}>{Object.entries(assignmentStatusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></td><td>{assignment.articleId ? <button className="table-action-button" onClick={() => onOpenArticle(assignment.articleId!)}>Laporan <ArrowRight size={14} /></button> : <span className="table-subtext">Belum ada laporan</span>}</td></tr>; })}</tbody></table></div>
        {!filtered.length && <div className="admin-empty-state"><ClipboardList size={38} /><h3>Tiada tugasan sepadan.</h3><p>Ubah penapis atau cipta tugasan liputan baharu.</p></div>}
        <div className="admin-table-footer"><span>Memaparkan {filtered.length} daripada {assignments.length} tugasan</span><small>Perubahan status direkodkan dengan tarikh kemas kini.</small></div>
      </section>

      {modalOpen && <div className="admin-modal-layer" role="dialog" aria-modal="true" aria-label="Cipta tugasan baharu"><button className="admin-modal-backdrop" onClick={() => setModalOpen(false)} /><form className="admin-modal assignment-modal" onSubmit={submit}><div className="admin-modal-head"><div><span className="eyebrow">ASSIGNMENT DESK</span><h2>Cipta tugasan liputan</h2><p>Arahan yang jelas membantu wartawan pulang dengan bahan yang lengkap.</p></div><button type="button" onClick={() => setModalOpen(false)}><X /></button></div><div className="admin-modal-body"><label className="full-field">Tajuk tugasan<input value={form.title} onChange={(event) => update('title', event.target.value)} placeholder="Contoh: Liputan program kesihatan komuniti" required /></label><div className="admin-form-grid"><label>Wartawan<select value={form.reporterId} onChange={(event) => update('reporterId', event.target.value)}>{reporters.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Keutamaan<select value={form.priority} onChange={(event) => update('priority', event.target.value)}><option value="normal">Biasa</option><option value="high">Tinggi</option><option value="urgent">Segera</option></select></label><label>Kategori berita<select value={form.category} onChange={(event) => update('category', event.target.value)}>{categories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select></label><label>Biro berkaitan<select value={form.bureauId} onChange={(event) => update('bureauId', event.target.value)}><option value="">Tiada biro khusus</option>{bureaus.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Tarikh & masa liputan<input type="datetime-local" value={form.coverageDate} onChange={(event) => update('coverageDate', event.target.value)} required /></label><label>Lokasi<input value={form.location} onChange={(event) => update('location', event.target.value)} placeholder="Lokasi liputan" required /></label></div><label className="full-field">Arahan tugasan<textarea value={form.instructions} onChange={(event) => update('instructions', event.target.value)} rows={5} placeholder="Sudut liputan, sumber yang perlu ditemu bual, keperluan gambar dan perkara yang perlu disahkan…" required /></label><div className="assignment-brief-tip"><ClipboardList size={18} /><p>Sertakan panduan privasi atau kebenaran gambar jika liputan melibatkan kanak-kanak, aduan atau isu keselamatan.</p></div></div><div className="admin-modal-footer"><button type="button" className="button admin-secondary-button" onClick={() => setModalOpen(false)}>Batal</button><button type="submit" className="button admin-primary-button"><Plus size={16} /> Simpan tugasan</button></div></form></div>}
    </div>
  );
}
