'use client';

import { useState } from 'react';
import { AlertCircle, CheckCircle2, Send } from 'lucide-react';
import type { BusinessCategory } from '@/lib/business-directory';

const DISTRICTS = ['Seremban','Port Dickson','Jempol','Jelebu','Kuala Pilah','Rembau','Tampin','Lain-lain'];

export function BusinessSubmissionForm({ categories }: { categories: BusinessCategory[] }) {
  const [form,setForm] = useState({
    name:'', description:'', category_id:categories[0]?.id ?? '', business_type:'physical',
    district:'Seremban', locality:'', address:'', contact_name:'', contact_phone:'',
    contact_email:'', whatsapp:'', website_url:'', facebook_url:'', instagram_url:'', tiktok_url:'', claims_bukit_kepayang_resident:false,
  });
  const [consent,setConsent] = useState(false);
  const [trap,setTrap] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [submitted,setSubmitted] = useState(false);

  function update<K extends keyof typeof form>(key:K,value:(typeof form)[K]) {
    setForm(current=>({...current,[key]:value}));
    setError('');
  }

  async function submit(event:React.FormEvent) {
    event.preventDefault();
    if(busy)return;
    if(!consent){setError('Sila sahkan persetujuan penggunaan maklumat untuk semakan direktori.');return;}
    setBusy(true);setError('');
    try {
      const response=await fetch('/api/public/business-submissions',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...form,consent,website_trap:trap}),
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok||data.code!=='SUBMITTED')throw new Error(data.error||'Permohonan tidak dapat dihantar.');
      setSubmitted(true);
    } catch(cause) {
      setError(cause instanceof Error?cause.message:'Sambungan tidak tersedia. Sila cuba semula.');
    } finally {setBusy(false);}
  }

  if(submitted)return <div className="business-form-success" role="status"><CheckCircle2 size={34}/><h3>Permohonan diterima</h3><p>Maklumat perniagaan sudah dihantar kepada BBK untuk semakan. Ia belum dipaparkan kepada umum. Kami akan menghubungi wakil perniagaan melalui maklumat yang diberikan.</p><button className="button button-primary" type="button" onClick={()=>{setSubmitted(false);setConsent(false);setForm({...form,name:'',description:'',locality:'',address:'',contact_name:'',contact_phone:'',contact_email:'',whatsapp:'',website_url:'',facebook_url:'',instagram_url:'',tiktok_url:'',claims_bukit_kepayang_resident:false});}}>Hantar perniagaan lain</button></div>;

  return <form className="business-submission-form" onSubmit={submit}>
    <div className="business-form-notice"><AlertCircle size={19}/><p>Permohonan akan disemak oleh BBK. Penghantaran borang tidak bermaksud perniagaan terus diterbitkan atau disahkan.</p></div>
    <div className="business-form-grid">
      <label>Nama perniagaan *<input required minLength={2} maxLength={140} value={form.name} onChange={e=>update('name',e.target.value)} placeholder="Contoh: Nama kedai atau syarikat"/></label>
      <label>Kategori *<select required value={form.category_id} onChange={e=>update('category_id',e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Jenis perniagaan *<select value={form.business_type} onChange={e=>update('business_type',e.target.value)}><option value="physical">Kedai fizikal</option><option value="online">Perniagaan dalam talian</option><option value="service">Perkhidmatan</option><option value="hybrid">Fizikal dan dalam talian</option></select></label>
      <label>Daerah *<select required value={form.district} onChange={e=>update('district',e.target.value)}>{DISTRICTS.map(d=><option key={d}>{d}</option>)}</select></label>
      <label>Kawasan / bandar<input maxLength={120} value={form.locality} onChange={e=>update('locality',e.target.value)} placeholder="Contoh: Bukit Kepayang, Senawang"/></label>
      <label>Alamat premis (jika ada)<input maxLength={300} value={form.address} onChange={e=>update('address',e.target.value)} placeholder="Alamat perniagaan, bukan alamat rumah peribadi"/></label>
      <label>Nama pemilik / wakil *<input required minLength={2} maxLength={100} value={form.contact_name} onChange={e=>update('contact_name',e.target.value)}/></label>
      <label>Nombor telefon untuk dihubungi *<input required minLength={8} maxLength={40} value={form.contact_phone} onChange={e=>update('contact_phone',e.target.value)} placeholder="Contoh: 0123456789"/></label>
      <label>WhatsApp perniagaan *<input required minLength={8} maxLength={40} value={form.whatsapp} onChange={e=>update('whatsapp',e.target.value)} placeholder="Contoh: 0123456789"/></label>
      <label>E-mel (pilihan)<input type="email" maxLength={254} value={form.contact_email} onChange={e=>update('contact_email',e.target.value)}/></label>
      <label className="business-local-claim"><input type="checkbox" checked={form.claims_bukit_kepayang_resident} onChange={e=>update('claims_bukit_kepayang_resident',e.target.checked)}/><span>Pengusaha / pemilik ialah penduduk Taman Bukit Kepayang. (Label komuniti hanya diberi selepas pengesahan BBK.)</span></label>
      <label className="business-form-wide">Penerangan perniagaan *<textarea required minLength={20} maxLength={2500} rows={4} value={form.description} onChange={e=>update('description',e.target.value)} placeholder="Terangkan produk atau perkhidmatan, pelanggan sasaran dan kawasan operasi."/></label>
      <label>Laman web (pilihan)<input type="url" maxLength={500} value={form.website_url} onChange={e=>update('website_url',e.target.value)} placeholder="https://"/></label>
      <label>Facebook (pilihan)<input type="url" maxLength={500} value={form.facebook_url} onChange={e=>update('facebook_url',e.target.value)} placeholder="https://"/></label>
      <label>Instagram (pilihan)<input type="url" maxLength={500} value={form.instagram_url} onChange={e=>update('instagram_url',e.target.value)} placeholder="https://"/></label>
      <label>TikTok (pilihan)<input type="url" maxLength={500} value={form.tiktok_url} onChange={e=>update('tiktok_url',e.target.value)} placeholder="https://"/></label>
    </div>
    <label className="business-honeypot" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={e=>setTrap(e.target.value)}/></label>
    <label className="business-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Saya mengesahkan maklumat ini benar dan bersetuju BBK menggunakannya untuk tujuan semakan serta penerbitan profil perniagaan yang diluluskan.</span></label>
    {error&&<p className="form-inline-error" role="alert">{error}</p>}
    <button className="button button-primary" type="submit" disabled={busy||categories.length===0}><Send size={16}/>{busy?'Menghantar permohonan…':'Hantar untuk semakan'}</button>
  </form>;
}
