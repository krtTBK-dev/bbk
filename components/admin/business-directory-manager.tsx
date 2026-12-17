'use client';

import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, RefreshCw, Store } from 'lucide-react';

type BusinessRow = {
  id:string; slug:string; name:string; description:string; category_id:string; business_type:string;
  district:string; locality:string; whatsapp:string; contact_name:string; contact_phone:string;
  contact_email:string; claims_bukit_kepayang_resident:boolean; is_bukit_kepayang_resident:boolean; verification_status:'pending'|'verified'|'rejected'|'suspended';
  created_at:string; verified_at:string|null;
};

async function request(url:string,init?:RequestInit){
  const response=await fetch(url,{cache:'no-store',...init});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'Permintaan gagal.');
  return data;
}

export function BusinessDirectoryManager(){
  const [rows,setRows]=useState<BusinessRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [page,setPage]=useState(1);
  const [total,setTotal]=useState(0);
  const pageSize=50;
  const totalPages=Math.max(1,Math.ceil(total/pageSize));
  const refresh=useCallback(async(nextPage=page)=>{
    const data=await request('/api/editorial/businesses?page='+nextPage+'&page_size='+pageSize);
    setRows(data.businesses??[]);
    setTotal(data.pagination?.total??0);
    setPage(data.pagination?.page??nextPage);
  },[page]);
  useEffect(()=>{
    let active=true;
    request('/api/editorial/businesses?page=1&page_size=50').then(data=>{
      if(active){setRows(data.businesses??[]);setTotal(data.pagination?.total??0);setPage(data.pagination?.page??1);}
    }).catch(cause=>{if(active)setError(cause instanceof Error?cause.message:'Direktori tidak dapat dimuat.');})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[]);
  async function decide(id:string,status:BusinessRow['verification_status'],localBadge=false){
    setBusy(id);setError('');setNotice('');
    try{
      await request('/api/editorial/businesses',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,verification_status:status,is_bukit_kepayang_resident:localBadge})});
      await refresh();
      setNotice(status==='verified'?'Perniagaan disahkan dan boleh dipaparkan kepada umum.':status==='rejected'?'Permohonan ditolak.':status==='suspended'?'Penyenaraian digantung.':'Status dikemas kini.');
    }catch(cause){setError(cause instanceof Error?cause.message:'Keputusan tidak dapat disimpan.');}
    finally{setBusy('');}
  }
  const pending=rows.filter(row=>row.verification_status==='pending');
  const published=rows.filter(row=>row.verification_status==='verified');
  const suspended=rows.filter(row=>row.verification_status==='suspended');
  return <div className="admin-module-stack">
    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Semakan permohonan perniagaan</h2><p>Semak butiran pemilik dan perniagaan sebelum meluluskan penyenaraian awam.</p></div><button className="button admin-secondary-button" type="button" onClick={()=>void refresh()}><RefreshCw size={15}/> Muat semula</button></div>
      <div className="business-admin-stats"><div><strong>{pending.length}</strong><span>Menunggu semakan (halaman ini)</span></div><div><strong>{published.length}</strong><span>Disahkan (halaman ini)</span></div><div><strong>{total}</strong><span>Jumlah semua rekod</span></div></div>
      {error&&<p className="form-inline-error" role="alert">{error}</p>}
      {notice&&<p className="form-inline-success" role="status">{notice}</p>}
      {loading?<p>Memuatkan permohonan…</p>:pending.length===0?<div className="admin-empty-small"><Store size={26}/><p>Tiada permohonan baharu menunggu semakan pada halaman ini.</p></div>:
      <div className="admin-panel-list">{pending.map(row=><article className="business-admin-row" key={row.id}>
        <div className="business-admin-row-main"><span className="business-admin-status">MENUNGGU SEMAKAN</span><h3>{row.name}</h3><p>{row.description}</p><div className="business-admin-meta"><span>{row.category_id}</span><span>{[row.locality,row.district].filter(Boolean).join(', ')}</span><span>Hantar: {new Date(row.created_at).toLocaleDateString('ms-MY')}</span></div><div className="business-admin-contact">{row.claims_bukit_kepayang_resident&&<strong className="business-admin-local-claim">Memohon label penduduk Bukit Kepayang</strong>}<br/><strong>Wakil:</strong> {row.contact_name} · {row.contact_phone}{row.contact_email ? ' · ' + row.contact_email : ''}<br/><strong>WhatsApp awam:</strong> {row.whatsapp}</div></div>
        <div className="business-admin-actions"><button type="button" className="button admin-primary-button" disabled={Boolean(busy)} onClick={()=>void decide(row.id,'verified',false)}>{busy===row.id?'Menyimpan…':<><BadgeCheck size={15}/> Sahkan</>}</button>{row.claims_bukit_kepayang_resident&&<button type="button" className="button admin-secondary-button" disabled={Boolean(busy)} onClick={()=>void decide(row.id,'verified',true)}>Sahkan + label TBK</button>}<button type="button" className="button admin-secondary-button" disabled={Boolean(busy)} onClick={()=>void decide(row.id,'rejected',false)}>Tolak</button></div>
      </article>)}</div>}
      <div className="admin-panel-head" aria-label="Navigasi halaman direktori"><p>Halaman {page} daripada {totalPages} · {total} rekod</p><div className="business-admin-actions"><button type="button" className="button admin-secondary-button" disabled={page<=1||loading} onClick={()=>void refresh(page-1)}>Sebelumnya</button><button type="button" className="button admin-secondary-button" disabled={page>=totalPages||loading} onClick={()=>void refresh(page+1)}>Seterusnya</button></div></div>
    </section>
    <section className="admin-panel"><div className="admin-panel-head"><div><h2>Senarai diterbitkan</h2><p>Penjual yang telah disahkan dan boleh dilihat oleh pengguna awam.</p></div></div>
      {published.length===0?<p className="admin-empty-small">Tiada perniagaan disahkan pada halaman ini.</p>:<div className="admin-panel-list">{published.map(row=><article className="business-admin-row compact" key={row.id}><div><strong>{row.name}</strong>{row.is_bukit_kepayang_resident&&<span className="business-admin-status">LABEL KOMUNITI TBK</span>}<p>{[row.locality,row.district].filter(Boolean).join(', ')} · {row.whatsapp}</p><small>Disahkan {row.verified_at?new Date(row.verified_at).toLocaleDateString('ms-MY'):'—'}</small></div><div className="business-admin-actions">{row.claims_bukit_kepayang_resident&&<button type="button" className="button admin-secondary-button" disabled={Boolean(busy)} onClick={()=>void decide(row.id,'verified',!row.is_bukit_kepayang_resident)}>{row.is_bukit_kepayang_resident?'Buang label TBK':'Sahkan label TBK'}</button>}<button type="button" className="button admin-secondary-button" disabled={Boolean(busy)} onClick={()=>void decide(row.id,'suspended',row.is_bukit_kepayang_resident)}>Gantung</button></div></article>)}</div>}
    </section>
    <section className="admin-panel"><div className="admin-panel-head"><div><h2>Penyenaraian digantung</h2><p>Rekod ini tidak dipaparkan kepada umum. Editor boleh mengaktifkannya semula selepas semakan.</p></div></div>
      {suspended.length===0?<p className="admin-empty-small">Tiada perniagaan digantung pada halaman ini.</p>:<div className="admin-panel-list">{suspended.map(row=><article className="business-admin-row compact" key={row.id}><div><strong>{row.name}</strong><p>{[row.locality,row.district].filter(Boolean).join(', ')} · {row.whatsapp}</p></div><div className="business-admin-actions"><button type="button" className="button admin-primary-button" disabled={Boolean(busy)} onClick={()=>void decide(row.id,'verified',row.is_bukit_kepayang_resident)}>{busy===row.id?'Menyimpan…':'Aktifkan semula'}</button></div></article>)}</div>}
    </section>
  </div>;
}
