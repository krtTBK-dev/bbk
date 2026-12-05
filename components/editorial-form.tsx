'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, ImagePlus, LockKeyhole, Send, X } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import type { NewsroomMessage } from '@/lib/types';

export function EditorialForm({ type }: { type: NewsroomMessage['type'] }) {
  const searchParams = useSearchParams();
  const { addMessage, publishedArticles, settings } = useNewsroom();
  const presetArticle = searchParams.get('artikel') ?? '';
  const [form, setForm] = useState({ name: '', contact: '', subject: type === 'correction' ? presetArticle : '', message: '', articleSlug: presetArticle });
  const [submitted, setSubmitted] = useState(false);
  /**
   * Lampiran gambar/dokumen.
   * Nota jujur: portal ini menyimpan data dalam localStorage, yang TIDAK boleh
   * menyimpan fail binari besar. Jadi fail disahkan dan dipaparkan di sini,
   * tetapi hanya METADATA-nya (nama, saiz, jenis) disimpan bersama mesej.
   * Editor dimaklumkan dengan jelas supaya tiada andaian fail sudah dihantar.
   */
  const [files, setFiles] = useState<{ name: string; size: number; type: string }[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const MAX_FILES = 3;
  const MAX_BYTES = 5 * 1024 * 1024; // 5 MB setiap fail

  function pilihFail(event: React.ChangeEvent<HTMLInputElement>) {
    const dipilih = Array.from(event.target.files ?? []);
    setFileError(null);
    const sah: { name: string; size: number; type: string }[] = [];
    for (const f of dipilih) {
      if (!/^image\//.test(f.type) && f.type !== 'application/pdf') {
        setFileError(`${f.name}: hanya gambar (JPG, PNG, WEBP) atau PDF diterima.`);
        continue;
      }
      if (f.size > MAX_BYTES) {
        setFileError(`${f.name}: saiz melebihi 5 MB.`);
        continue;
      }
      sah.push({ name: f.name, size: f.size, type: f.type });
    }
    setFiles((semasa) => {
      const gabung = [...semasa, ...sah].slice(0, MAX_FILES);
      if (semasa.length + sah.length > MAX_FILES) setFileError(`Maksimum ${MAX_FILES} lampiran.`);
      return gabung;
    });
    event.target.value = '';
  }

  function buangFail(nama: string) {
    setFiles((semasa) => semasa.filter((f) => f.name !== nama));
  }

  const config = {
    contact: { title: 'Mesej kepada editor', name: 'Nama', subject: 'Perkara', placeholder: 'Ceritakan cadangan liputan, isu atau mesej anda dengan fakta yang boleh disemak.', button: 'Simpan mesej demo' },
    correction: { title: 'Permintaan pembetulan', name: 'Nama (boleh menggunakan inisial)', subject: 'Artikel berkaitan', placeholder: 'Nyatakan fakta yang tidak tepat, maklumat pembetulan dan sumber sokongan jika ada.', button: 'Simpan permintaan demo' },
    business: { title: 'Cadangan direktori Dunia Perniagaan & Digital', name: 'Nama pemilik / wakil', subject: 'Nama perniagaan', placeholder: 'Nyatakan jenis perniagaan, kawasan operasi, saluran e-dagang (laman web / kedai dalam talian / pesanan mesej) dan maklumat yang boleh disahkan. Jangan masukkan kata laluan atau butiran pembayaran.', button: 'Simpan cadangan demo' },
    complaint: { title: 'Catatan aduan kejiranan', name: 'Nama / inisial', subject: 'Isu ringkas', placeholder: 'Untuk demonstrasi, gunakan maklumat rekaan sahaja. Jangan masukkan alamat, nombor pengenalan atau butiran peribadi sebenar.', button: 'Simpan aduan demo' },
  }[type];

  function update(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    addMessage({ type, ...form, subject: form.subject || config.title, attachments: files });
    setSubmitted(true);
  }

  if (submitted) return <div className="form-success"><CheckCircle2 size={38} /><h2>Rekod demo disimpan.</h2><p>Maklumat ini disimpan dalam storan pelayar pada peranti ini sahaja. Ia <strong>belum dihantar</strong> kepada editor atau mana-mana pihak.</p><button className="button button-primary" onClick={() => { setSubmitted(false); setForm({ name: '', contact: '', subject: '', message: '', articleSlug: '' }); setFiles([]); }}>Buat catatan lain</button></div>;

  return (
    <form className="editorial-form" onSubmit={submit}>
      <div className="local-form-warning"><AlertCircle size={20} /><div><strong>Borang demonstrasi storan tempatan</strong><p>Rekod tidak meninggalkan pelayar ini dan belum dihantar kepada editor. {type === 'complaint' ? 'Jangan masukkan maklumat peribadi atau aduan sebenar.' : 'Gunakan kandungan ujian sahaja.'}</p></div></div>
      <h2>{config.title}</h2>
      {type === 'correction' && <label>Artikel<select value={form.articleSlug} onChange={(event) => { update('articleSlug', event.target.value); update('subject', event.target.value); }} required><option value="">Pilih artikel</option>{publishedArticles.map((article) => <option key={article.id} value={article.slug}>{article.title}</option>)}</select></label>}
      <div className="form-two-columns"><label>{config.name}<input value={form.name} onChange={(event) => update('name', event.target.value)} required maxLength={100} /></label><label>E-mel / nombor hubungan<input value={form.contact} onChange={(event) => update('contact', event.target.value)} required maxLength={120} /></label></div>
      {type !== 'correction' && <label>{config.subject}<input value={form.subject} onChange={(event) => update('subject', event.target.value)} required maxLength={160} /></label>}
      <label>Butiran<textarea value={form.message} onChange={(event) => update('message', event.target.value)} placeholder={config.placeholder} required rows={7} maxLength={3000} /></label>
      <div className="form-upload">
        <span className="form-upload-label">Lampiran gambar / dokumen <em>(pilihan)</em></span>
        <label className="form-upload-drop">
          <ImagePlus size={20} />
          <span><strong>Pilih fail</strong> atau seret ke sini</span>
          <small>Gambar JPG, PNG, WEBP atau PDF · maksimum 5 MB setiap fail · sehingga {MAX_FILES} fail</small>
          <input type="file" accept="image/*,application/pdf" multiple onChange={pilihFail} />
        </label>
        {fileError && <p className="form-upload-error">{fileError}</p>}
        {files.length > 0 && (
          <ul className="form-upload-list">
            {files.map((f) => (
              <li key={f.name}>
                <span>{f.name} <small>{(f.size / 1024).toFixed(0)} KB</small></span>
                <button type="button" onClick={() => buangFail(f.name)} aria-label={`Buang ${f.name}`}><X size={14} /></button>
              </li>
            ))}
          </ul>
        )}
        <p className="form-upload-note">
          Demonstrasi: fail <strong>tidak dimuat naik ke pelayan</strong> dan hanya butirannya dicatat dalam storan pelayar.
          Untuk pelancaran sebenar, muat naik mesti disambungkan kepada storan selamat dengan kawalan akses.
        </p>
      </div>
      <div className="form-consent"><LockKeyhole size={16} /><p>Jangan masukkan kata laluan, nombor pengenalan, maklumat kewangan atau data sensitif. Untuk pelancaran sebenar, borang ini mesti disambungkan kepada backend dengan kawalan akses dan polisi penyimpanan.</p></div>
      <button type="submit" className="button button-primary"><Send size={16} /> {config.button}</button>
      {settings.contactEmail && type === 'contact' && <a className="text-link" href={`mailto:${settings.contactEmail}`}>Atau e-mel editor secara langsung</a>}
    </form>
  );
}
