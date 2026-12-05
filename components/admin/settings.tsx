'use client';

import { useState } from 'react';
import { AlertCircle, BadgeCheck, Building2, CheckCircle2, CircleDollarSign, Database, Download, HardDrive, KeyRound, RotateCcw, Save, ShieldCheck, Store, UserRound } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';

export function NewsroomSettings() {
  const newsroom = useNewsroom();
  const { settings, reporters, bureaus, updateSettings, updateReporter, verifyBureauInformation, resetDemo } = newsroom;
  const [form, setForm] = useState(settings);
  const [reporterForms, setReporterForms] = useState(reporters);
  const [feedback, setFeedback] = useState('');

  function save(event: React.FormEvent) {
    event.preventDefault();
    updateSettings(form);
    reporterForms.forEach((reporter) => updateReporter(reporter.id, reporter));
    verifyBureauInformation(form.organizationVerified);
    setFeedback('Tetapan organisasi dan nama wartawan disimpan dalam pelayar ini.');
    window.setTimeout(() => setFeedback(''), 3500);
  }

  function exportData() {
    const { hydrated, storageError, publishedArticles, activeRole, activeReporterId, ...data } = newsroom;
    const safeData = Object.fromEntries(Object.entries(data).filter(([, value]) => typeof value !== 'function'));
    const url = URL.createObjectURL(new Blob([JSON.stringify(safeData, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = `bbk-sandaran-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(url);
  }

  return (
    <form className="settings-page" onSubmit={save}>
      {feedback && <div className="admin-toast"><CheckCircle2 size={17} />{feedback}</div>}
      <section className="admin-panel settings-section"><div className="settings-section-head"><span><Building2 size={21} /></span><div><h3>Identiti penerbitan</h3><p>Maklumat asas meja editor dan saluran rasmi.</p></div></div><div className="settings-section-body"><div className="admin-form-grid"><label>Nama ketua editor<input value={form.editorName} onChange={(event) => setForm((current) => ({ ...current, editorName: event.target.value }))} required /></label><label>E-mel rasmi editor<input type="email" value={form.contactEmail} onChange={(event) => setForm((current) => ({ ...current, contactEmail: event.target.value }))} placeholder="Belum ditetapkan" /></label><label>URL Facebook rasmi<input type="url" value={form.facebookUrl} onChange={(event) => setForm((current) => ({ ...current, facebookUrl: event.target.value }))} placeholder="https://facebook.com/…" /></label><label>URL Instagram rasmi<input type="url" value={form.instagramUrl} onChange={(event) => setForm((current) => ({ ...current, instagramUrl: event.target.value }))} placeholder="https://instagram.com/…" /></label><label>URL WhatsApp rasmi<input type="url" value={form.whatsappUrl} onChange={(event) => setForm((current) => ({ ...current, whatsappUrl: event.target.value }))} placeholder="https://wa.me/…" /></label></div><label className="verification-toggle"><input type="checkbox" checked={form.demoNotice} onChange={(event) => setForm((current) => ({ ...current, demoNotice: event.target.checked }))} /><span><strong>Papar notis kandungan demonstrasi</strong><small>Disyorkan kekal aktif sehingga semua artikel contoh digantikan dengan berita yang disahkan.</small></span></label></div></section>

      <section className="admin-panel settings-section"><div className="settings-section-head"><span><UserRound size={21} /></span><div><h3>Akaun wartawan</h3><p>Tukar nama label dan status tiga akaun. E-mel belum digunakan untuk Auth.</p></div></div><div className="settings-section-body reporter-settings-list">{reporterForms.map((reporter, index) => <div key={reporter.id}><span className="reporter-settings-number">0{index + 1}</span><label>Nama paparan<input value={reporter.name} onChange={(event) => setReporterForms((current) => current.map((item) => item.id === reporter.id ? { ...item, name: event.target.value } : item))} required /></label><label>E-mel akaun (belum aktif)<input type="email" value={reporter.email} onChange={(event) => setReporterForms((current) => current.map((item) => item.id === reporter.id ? { ...item, email: event.target.value } : item))} placeholder="nama@contoh.my" /></label><label className="active-reporter-toggle"><input type="checkbox" checked={reporter.active} onChange={(event) => setReporterForms((current) => current.map((item) => item.id === reporter.id ? { ...item, active: event.target.checked } : item))} /><span>Aktif</span></label></div>)}</div></section>

      <section className="admin-panel settings-section"><div className="settings-section-head"><span><BadgeCheck size={21} /></span><div><h3>Pengesahan lapan biro</h3><p>Nama ahli tidak dipaparkan pada halaman awam sebelum disahkan.</p></div></div><div className="settings-section-body"><div className="bureau-settings-grid">{bureaus.map((bureau) => <div key={bureau.id}><strong>{bureau.name}</strong><span>{bureau.members.join(' · ')}</span><small className={bureau.verified ? 'verified' : ''}>{bureau.verified ? 'Disahkan' : 'Belum disahkan'}</small></div>)}</div><label className="verification-toggle important"><input type="checkbox" checked={form.organizationVerified} onChange={(event) => setForm((current) => ({ ...current, organizationVerified: event.target.checked }))} /><span><strong>Saya telah mengesahkan nama ketua editor, wartawan dan keahlian biro untuk penerbitan awam</strong><small>Tandakan hanya selepas mendapat pengesahan daripada pihak KRT yang mempunyai mandat. Perubahan berkuat kuasa apabila butang Simpan ditekan.</small></span></label></div></section>

      <section className="admin-panel settings-section"><div className="settings-section-head"><span><Database size={21} /></span><div><h3>Status sambungan sistem</h3><p>Status sebenar versi ini—tiada integrasi yang direka.</p></div></div><div className="settings-section-body system-status-grid"><div><Database /><span>Pangkalan data<strong>Belum disambungkan</strong><small>localStorage pelayar</small></span></div><div><KeyRound /><span>Authentication<strong>Belum aktif</strong><small>Pilihan peranan demo UI</small></span></div><div><HardDrive /><span>Storage<strong>Tempatan</strong><small>Data URL · 800 KB/fail</small></span></div><div><ShieldCheck /><span>RLS<strong>Skema disediakan</strong><small>Belum digunakan tanpa Supabase</small></span></div></div><div className="backend-next-step"><AlertCircle size={18} /><p>Skema SQL, polisi RLS dan pembolehubah persekitaran disertakan dalam projek. Ia perlu dilaksanakan pada projek Supabase sebenar dan adapter data frontend perlu diganti sebelum integrasi boleh dianggap berfungsi.</p></div></section>

      <section className="admin-panel settings-section"><div className="settings-section-head"><span><CircleDollarSign size={21} /></span><div><h3>Monetisasi masa hadapan</h3><p>Struktur disediakan; semua kutipan kekal tidak aktif.</p></div></div><div className="settings-section-body monetization-grid">{['Penajaan berita berlabel', 'Iklan perniagaan tempatan', 'Direktori premium', 'Dunia Perniagaan & Digital', 'Penajaan program komuniti', 'Kandungan komersial berlabel'].map((item) => <div key={item}><Store size={17} /><span>{item}</span><button type="button" disabled>Belum aktif</button></div>)}</div><p className="settings-footnote">Pembayaran tidak boleh diaktifkan sebelum pemilikan akaun, mandat kutipan, penerima hasil, pendedahan komersial dan kelulusan KRT ditetapkan.</p></section>

      <div className="settings-save-bar"><button type="submit" className="button admin-primary-button"><Save size={17} /> Simpan semua tetapan</button><span>Perubahan disimpan secara tempatan, bukan pada pelayan.</span></div>

      <section className="admin-panel settings-section data-controls"><div className="settings-section-head"><span><HardDrive size={21} /></span><div><h3>Data & pemulihan</h3><p>Eksport sandaran JSON atau kembalikan semua kandungan demonstrasi asal.</p></div></div><div className="settings-section-body"><button type="button" className="button admin-secondary-button" onClick={exportData}><Download size={16} /> Eksport sandaran JSON</button><div className="danger-zone"><div><strong>Set semula data demonstrasi</strong><p>Memadam semua perubahan, laporan baharu, mesej, analitik dan tetapan pada pelayar ini.</p></div><button type="button" className="button admin-danger-button" onClick={() => { if (window.confirm('Set semula semua data demo? Semua perubahan tempatan akan dipadam dan tidak boleh diundur.')) { resetDemo(); setForm(settings); setFeedback('Data demonstrasi asal dipulihkan.'); } }}><RotateCcw size={16} /> Set semula data</button></div></div></section>
    </form>
  );
}
