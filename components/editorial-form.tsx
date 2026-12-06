'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, LockKeyhole, Send } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';

const EDITOR_EMAIL = 'krtbukitkepayang@gmail.com';

type FormKind = 'contact' | 'correction' | 'business' | 'complaint';

export function EditorialForm({ type }: { type: FormKind }) {
  const searchParams = useSearchParams();
  const { publishedArticles } = useNewsroom();
  const presetArticle = searchParams.get('artikel') ?? '';
  const [form, setForm] = useState({ name: '', contact: '', subject: type === 'correction' ? presetArticle : '', message: '', articleSlug: presetArticle });
  const [emailHref, setEmailHref] = useState('');
  const config: Record<FormKind, { title: string; name: string; subject: string; placeholder: string }> = {
    contact: { title: 'Mesej kepada editor', name: 'Nama', subject: 'Perkara', placeholder: 'Ceritakan cadangan liputan, isu atau mesej anda dengan fakta yang boleh disemak.' },
    correction: { title: 'Permintaan pembetulan', name: 'Nama (atau inisial)', subject: 'Artikel berkaitan', placeholder: 'Nyatakan fakta yang tidak tepat, cadangan pembetulan dan sumber sokongan.' },
    business: { title: 'Cadangan direktori perniagaan', name: 'Nama pemilik / wakil', subject: 'Nama perniagaan', placeholder: 'Nyatakan jenis perniagaan, kawasan operasi dan maklumat yang boleh disahkan. Jangan masukkan kata laluan atau butiran pembayaran.' },
    complaint: { title: 'Aduan kejiranan', name: 'Nama / inisial', subject: 'Isu ringkas', placeholder: 'Terangkan isu setakat yang perlu. Elakkan nombor pengenalan, alamat rumah atau butiran peribadi pihak lain.' },
  };
  const text = config[type];

  function update(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const subject = form.subject || text.title;
    const body = [
      `Jenis: ${text.title}`,
      `Nama: ${form.name}`,
      `Hubungan: ${form.contact}`,
      form.articleSlug ? `Artikel: ${form.articleSlug}` : '',
      '',
      form.message,
    ].filter(Boolean).join('\n');
    const href = `mailto:${EDITOR_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setEmailHref(href);
    window.location.href = href;
  }

  if (emailHref) return (
    <div className="form-success">
      <CheckCircle2 size={38} />
      <h2>E-mel disediakan</h2>
      <p>Butiran belum dihantar atau disimpan oleh laman ini. Semak mesej dalam aplikasi e-mel anda dan tekan hantar di sana. Jika aplikasi tidak terbuka, gunakan pautan di bawah.</p>
      <a className="button button-primary" href={emailHref}><Send size={16} /> Buka e-mel kepada editor</a>
    </div>
  );

  return (
    <form className="editorial-form" onSubmit={submit}>
      <div className="local-form-warning"><AlertCircle size={20} /><div><strong>Penghantaran melalui e-mel</strong><p>Laman ini tidak menyimpan atau menghantar kandungan borang. Butang akan membuka aplikasi e-mel anda untuk dihantar sendiri kepada editor.</p></div></div>
      <h2>{text.title}</h2>
      {type === 'correction' && <label>Artikel<select value={form.articleSlug} onChange={(event) => { update('articleSlug', event.target.value); update('subject', event.target.value); }} required><option value="">Pilih artikel</option>{publishedArticles.map((article) => <option key={article.id} value={article.slug}>{article.title}</option>)}</select></label>}
      <div className="form-two-columns"><label>{text.name}<input value={form.name} onChange={(event) => update('name', event.target.value)} required maxLength={100} /></label><label>E-mel / nombor hubungan<input value={form.contact} onChange={(event) => update('contact', event.target.value)} required maxLength={120} /></label></div>
      {type !== 'correction' && <label>{text.subject}<input value={form.subject} onChange={(event) => update('subject', event.target.value)} required maxLength={160} /></label>}
      <label>Butiran<textarea value={form.message} onChange={(event) => update('message', event.target.value)} placeholder={text.placeholder} required rows={7} maxLength={3000} /></label>
      <div className="form-consent"><LockKeyhole size={16} /><p>Elakkan kata laluan, nombor pengenalan dan maklumat kewangan. Jika perlu melampirkan dokumen, tambahkannya sendiri dalam aplikasi e-mel selepas ia dibuka.</p></div>
      <button type="submit" className="button button-primary"><Send size={16} /> Buka aplikasi e-mel</button>
      <p className="text-link">E-mel penerima: {EDITOR_EMAIL}</p>
    </form>
  );
}
