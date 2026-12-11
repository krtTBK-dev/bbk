'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, LockKeyhole, Send } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';

type FormKind = 'contact' | 'correction' | 'business' | 'complaint';
type Receipt = { referenceNumber: string; accessCode: string };

export function EditorialForm({ type }: { type: FormKind }) {
  const searchParams = useSearchParams();
  const { publishedArticles } = useNewsroom();
  const presetArticle = searchParams.get('artikel') ?? '';
  const [form, setForm] = useState({ name: '', contact: '', subject: type === 'correction' ? presetArticle : '', message: '', articleSlug: presetArticle });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [website, setWebsite] = useState('');
  const config: Record<FormKind, { title: string; name: string; subject: string; placeholder: string }> = {
    contact: { title: 'Mesej kepada editor', name: 'Nama', subject: 'Perkara', placeholder: 'Ceritakan cadangan liputan, isu atau mesej anda dengan fakta yang boleh disemak.' },
    correction: { title: 'Permintaan pembetulan', name: 'Nama (atau inisial)', subject: 'Artikel berkaitan', placeholder: 'Nyatakan fakta yang tidak tepat, cadangan pembetulan dan sumber sokongan.' },
    business: { title: 'Cadangan direktori perniagaan', name: 'Nama pemilik / wakil', subject: 'Nama perniagaan', placeholder: 'Nyatakan jenis perniagaan, kawasan operasi dan maklumat yang boleh disahkan. Jangan masukkan kata laluan atau butiran pembayaran.' },
    complaint: { title: 'Aduan kejiranan', name: 'Nama / inisial', subject: 'Isu ringkas', placeholder: 'Terangkan isu setakat yang perlu. Elakkan nombor pengenalan, alamat rumah atau butiran peribadi pihak lain.' },
  };
  const text = config[type];

  function update(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
    setError('');
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/public/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, type, website }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.code !== 'SAVED' || !result.referenceNumber || !result.accessCode) {
        throw new Error(result.error || 'Mesej tidak dapat disimpan. Sila cuba semula.');
      }
      setReceipt({ referenceNumber: result.referenceNumber, accessCode: result.accessCode });
      setWebsite('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Peti mesej tidak dapat mengesahkan penghantaran.');
    } finally {
      setBusy(false);
    }
  }

  if (receipt) return (
    <div className="form-success">
      <CheckCircle2 size={38} />
      <h2>Mesej berjaya diterima</h2>
      <p>Kiriman anda telah direkodkan dalam peti mesej newsroom Buletin Bukit Kepayang.</p>
      <div className="admin-panel" style={{ width: '100%', textAlign: 'left' }}>
        <p><strong>Nombor rujukan</strong><br />{receipt.referenceNumber}</p>
        <p><strong>Kod akses</strong><br />{receipt.accessCode}</p>
        <p>Simpan kedua-dua maklumat ini untuk rujukan. Kod akses tidak akan dipaparkan semula selepas halaman ditutup.</p>
      </div>
      <button className="button button-primary" type="button" onClick={() => { setReceipt(null); setForm({ name: '', contact: '', subject: type === 'correction' ? presetArticle : '', message: '', articleSlug: presetArticle }); }}>Hantar mesej lain</button>
    </div>
  );

  return (
    <form className="editorial-form" onSubmit={submit}>
      <div className="local-form-warning"><AlertCircle size={20} /><div><strong>Penghantaran terus kepada newsroom</strong><p>Mesej dihantar dan disimpan dalam peti mesej editorial. Editor akan menilai kandungan sebelum sebarang tindakan lanjut.</p></div></div>
      <h2>{text.title}</h2>
      {type === 'correction' && <label>Artikel<select value={form.articleSlug} onChange={(event) => { update('articleSlug', event.target.value); update('subject', event.target.value); }} required><option value="">Pilih artikel</option>{publishedArticles.map((article) => <option key={article.id} value={article.slug}>{article.title}</option>)}</select></label>}
      <div className="form-two-columns"><label>{text.name}<input value={form.name} onChange={(event) => update('name', event.target.value)} required maxLength={100} /></label><label>E-mel / nombor hubungan<input value={form.contact} onChange={(event) => update('contact', event.target.value)} required maxLength={120} /></label></div>
      {type !== 'correction' && <label>{text.subject}<input value={form.subject} onChange={(event) => update('subject', event.target.value)} required maxLength={130} /></label>}
      <label>Butiran<textarea value={form.message} onChange={(event) => update('message', event.target.value)} placeholder={text.placeholder} required rows={7} maxLength={3000} /></label>
      <label aria-hidden="true" style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0 }}>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></label>
      <div className="form-consent"><LockKeyhole size={16} /><p>Elakkan kata laluan, nombor pengenalan dan maklumat kewangan. Mesej anda disimpan untuk semakan editorial dan balasan yang berkaitan sahaja.</p></div>
      {error && <p role="alert" className="form-inline-error">{error}</p>}
      <button type="submit" className="button button-primary" disabled={busy}><Send size={16} />{busy ? 'Menghantar…' : 'Hantar kepada editor'}</button>
    </form>
  );
}
