'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, BadgeCheck, MapPin, Search, Store } from 'lucide-react';
import type { BusinessCategory, PublicBusiness } from '@/lib/business-directory';
import { BUSINESS_TYPE_LABELS } from '@/lib/business-directory';
import { BusinessSubmissionForm } from '@/components/business-submission-form';

export function BusinessDirectory({ businesses, categories }: { businesses: PublicBusiness[]; categories: BusinessCategory[] }) {
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('all');
  const [district,setDistrict]=useState('all');
  const [communityOnly,setCommunityOnly]=useState(false);
  const [page,setPage]=useState(1);
  const pageSize=12;
  const categoryMap=useMemo(()=>new Map(categories.map(item=>[item.id,item.name])),[categories]);
  const districts=useMemo(()=>Array.from(new Set(businesses.map(item=>item.district).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ms')),[businesses]);
  const filtered=useMemo(()=>{
    const term=query.trim().toLocaleLowerCase('ms');
    return businesses.filter(item=>{
      const matchesCategory=category==='all'||item.category_id===category;
      const matchesDistrict=district==='all'||item.district===district;
      const haystack=[item.name,item.description,item.district,item.locality,categoryMap.get(item.category_id)??''].join(' ').toLocaleLowerCase('ms');
      return matchesCategory&&matchesDistrict&&(!communityOnly||item.is_bukit_kepayang_resident)&&(!term||haystack.includes(term));
    }).sort((a,b)=>Number(b.is_featured)-Number(a.is_featured)||a.name.localeCompare(b.name,'ms'));
  },[businesses,category,district,query,categoryMap,communityOnly]);
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visible=filtered.slice((page-1)*pageSize,page*pageSize);
  function resetPage(action:()=>void){action();setPage(1);}

  return <main className="business-directory-page">
    <section className="business-directory-hero"><div className="container">
      <span className="eyebrow">BBK · DUNIA PERNIAGAAN & DIGITAL</span>
      <h1>Direktori Perniagaan<br/><em>Seremban & Negeri Sembilan</em></h1>
      <p>Temui perniagaan, produk dan perkhidmatan tempatan. Cari mengikut kategori dan daerah, kemudian hubungi peniaga secara terus.</p>
      <div className="business-directory-search"><Search size={20}/><input value={query} onChange={e=>resetPage(()=>setQuery(e.target.value))} placeholder="Cari nama perniagaan, produk atau perkhidmatan…" aria-label="Cari perniagaan"/></div>
      <div className="business-directory-hero-meta"><span><BadgeCheck size={16}/> Senarai disemak sebelum diterbitkan</span><span><MapPin size={16}/> 7 daerah Negeri Sembilan</span></div>
    </div></section>

    <section className="container business-directory-main">
      <div className="business-directory-section-head"><div><span className="eyebrow">JELAJAH PERNIAGAAN</span><h2>Kategori perniagaan</h2></div><span className="business-directory-count">{businesses.length} perniagaan disahkan</span></div>
      <div className="business-category-grid">
        <button type="button" className={category==='all'?'active':''} onClick={()=>resetPage(()=>setCategory('all'))}><span className="business-category-symbol"><Store/></span><strong>Semua kategori</strong></button>
        {categories.map(item=><button type="button" key={item.id} className={category===item.id?'active':''} onClick={()=>resetPage(()=>setCategory(item.id))}><span className="business-category-symbol"><Store/></span><strong>{item.name}</strong></button>)}
      </div>
      <div className="business-results-head"><div><h2>{category==='all'?'Semua perniagaan':categoryMap.get(category)}</h2><p>{filtered.length} hasil carian</p></div><label className="business-community-filter"><input type="checkbox" checked={communityOnly} onChange={e=>resetPage(()=>setCommunityOnly(e.target.checked))}/> Peniaga komuniti Bukit Kepayang</label><label>Daerah<select value={district} onChange={e=>resetPage(()=>setDistrict(e.target.value))}><option value="all">Semua daerah</option>{districts.map(item=><option key={item}>{item}</option>)}</select></label></div>
      {visible.length?<>
        <div className="business-card-grid">{visible.map(item=><article className="business-card" key={item.id}>
          <div className="business-card-link">
            <Link href={`/direktori-perniagaan/${item.slug}`} className="business-card-image-link" aria-label={`Lihat profil ${item.name}`}>
              <div className="business-card-image">{item.logo_url?<img src={item.logo_url} alt={`Logo ${item.name}`} loading="lazy"/>:<Store size={36}/>}{item.is_featured&&<span className="business-featured-tag">Pilihan</span>}{item.is_bukit_kepayang_resident&&<span className="business-local-tag">Komuniti TBK</span>}</div>
            </Link>
            <div className="business-card-content"><span className="business-card-category">{categoryMap.get(item.category_id)??'Perniagaan'}</span><h3><Link href={`/direktori-perniagaan/${item.slug}`}>{item.name}</Link></h3><p>{item.description}</p><span className="business-card-location"><MapPin size={14}/>{[item.locality,item.district].filter(Boolean).join(', ')}</span><span className="business-card-type">{BUSINESS_TYPE_LABELS[item.business_type]}</span></div>
          </div>
          <a className="business-card-contact" href={`https://wa.me/${item.whatsapp.replace(/[^0-9]/g,'')}`} target="_blank" rel="noreferrer">WhatsApp peniaga <ArrowRight size={15}/></a>
        </article>)}</div>
        {pages>1&&<nav className="business-pagination" aria-label="Halaman direktori"><button type="button" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Sebelumnya</button><span>Halaman {page} daripada {pages}</span><button type="button" disabled={page===pages} onClick={()=>setPage(p=>p+1)}>Seterusnya</button></nav>}
      </>:<div className="business-directory-empty"><Store size={42}/><h3>{businesses.length===0?'Direktori sedang menerima penyertaan pertama.':'Tiada perniagaan ditemui.'}</h3><p>{businesses.length===0?'Belum ada perniagaan yang disahkan untuk dipaparkan. Peniaga boleh menghantar maklumat untuk semakan BBK.':'Cuba ubah kata carian atau penapis daerah dan kategori.'}</p>{(query||category!=='all'||district!=='all')&&<button type="button" className="button admin-secondary-button" onClick={()=>{setQuery('');setCategory('all');setDistrict('all');setCommunityOnly(false);setPage(1);}}>Kosongkan penapis</button>}</div>}
    </section>

    <section className="business-directory-register" id="daftar"><div className="container business-register-grid"><div><span className="eyebrow">PENIAGA NEGERI SEMBILAN</span><h2>Daftarkan perniagaan anda dalam direktori BBK.</h2><p>Penyertaan dibuka kepada peniaga di seluruh Negeri Sembilan. Setiap permohonan akan disemak sebelum profil diterbitkan. Tiada bayaran dikenakan pada peringkat pengenalan ini.</p><ul><li>Profil perniagaan dan lokasi</li><li>Pautan WhatsApp serta saluran digital</li><li>Katalog produk dan pesanan WhatsApp akan menyusul pada fasa berikutnya</li></ul></div><BusinessSubmissionForm categories={categories}/></div></section>
  </main>;
}
