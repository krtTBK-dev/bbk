'use client';

import { useCallback, useEffect, useState } from 'react';
import { useNewsroom } from '@/context/newsroom';
import { DEFAULT_IDENTITY, FONT_PILIHAN, type IdentityConfig } from '@/lib/site-identity';
import { identityStyle } from '@/lib/use-site-identity';
import { createDefaultSections, META_BY_ID, type HomepageSectionConfig, type HomepageSectionId, type HomepageZone } from '@/lib/homepage-layout';

type TeamRole = { user_id: string; role: string; status: string };
type TeamProfile = { user_id: string; full_name: string };
type Assignment = {
  id: string; title: string; reporterId: string; reporterName?: string; category: string;
  location: string; coverageDate: string; instructions: string; priority: 'normal'|'high'|'urgent';
  status: string; createdAt: string; updatedAt: string;
};
type CalendarEvent = {
  id: string; title: string; description: string; starts_at: string; ends_at: string|null;
  location: string; category: string; status: 'draft'|'published'|'cancelled';
};
type InboxMessage = {
  id: string; reference_number: string; name: string; contact: string; subject: string;
  message: string; status: 'open'|'reviewing'|'resolved'; created_at: string;
};
type Communication = {
  id: string; complaint_id: string; event_type: string; visibility: string; body: string;
  actor_role: string; created_at: string;
};
async function jsonRequest(url: string, init?: RequestInit) {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Permintaan gagal. Data tidak disimpan.');
  return data;
}
function feedbackError(error: unknown) { return error instanceof Error ? error.message : 'Backend tidak mengesahkan tindakan.'; }
function localDateInput() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0,10);
}
function localDateTimeInput(offsetMs = 0) {
  const date = new Date(Date.now() + offsetMs);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0,16);
}

export function AssignmentDesk() {
  const { categories } = useNewsroom();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [roles, setRoles] = useState<TeamRole[]>([]);
  const [profiles, setProfiles] = useState<TeamProfile[]>([]);
  const [form, setForm] = useState({ title: '', reporterId: '', category: categories[0]?.slug ?? 'berita-komuniti', location: '', coverageDate: localDateInput(), instructions: '', priority: 'normal' as 'normal'|'high'|'urgent' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = useCallback(async () => {
    const [a,t] = await Promise.all([jsonRequest('/api/editorial/assignments'), jsonRequest('/api/editorial/team')]);
    setAssignments(a.assignments ?? []); setRoles(t.roles ?? []); setProfiles(t.profiles ?? []);
  }, []);
  useEffect(() => { let active = true; refresh().catch((e) => { if(active) setError(feedbackError(e)); }).finally(() => { if(active) setLoading(false); }); return () => { active = false; }; }, [refresh]);
  const journalists = roles.filter((r) => r.role === 'journalist' && r.status === 'active');
  const displayName = (id: string) => profiles.find((p) => p.user_id === id)?.full_name ?? id;
  async function create(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await jsonRequest('/api/editorial/assignments', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(form) });
      setForm((v) => ({ ...v, title:'', location:'', instructions:'' }));
      await refresh(); setNotice('Tugasan berjaya disimpan dalam Supabase.');
    } catch(e) { setError(feedbackError(e)); } finally { setBusy(false); }
  }
  async function setStatus(id: string, status: string) {
    setBusy(true); setError(''); setNotice('');
    try { await jsonRequest('/api/editorial/assignments', { method:'PATCH', headers:{'content-type':'application/json'}, body:JSON.stringify({id,status}) }); await refresh(); setNotice('Status tugasan dikemas kini.'); }
    catch(e) { setError(feedbackError(e)); } finally { setBusy(false); }
  }
  return <div className="admin-module-stack">
    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Agihan tugasan liputan</h2><p>Setiap tugasan dipautkan kepada akaun wartawan aktif dan disimpan dalam pangkalan data.</p></div></div>
      <form className="settings-page" onSubmit={create}>
        <label>Tajuk tugasan<input required maxLength={180} value={form.title} onChange={(e)=>setForm({...form,title:e.target.value})}/></label>
        <label>Wartawan bertugas<select required value={form.reporterId} onChange={(e)=>setForm({...form,reporterId:e.target.value})}><option value="">Pilih wartawan aktif</option>{journalists.map((r)=><option key={r.user_id} value={r.user_id}>{displayName(r.user_id)}</option>)}</select></label>
        <label>Kategori<select value={form.category} onChange={(e)=>setForm({...form,category:e.target.value})}>{categories.filter((c)=>c.active!==false).map((c)=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
        <label>Lokasi liputan<input required maxLength={240} value={form.location} onChange={(e)=>setForm({...form,location:e.target.value})}/></label>
        <label>Tarikh liputan<input type="date" required value={form.coverageDate} onChange={(e)=>setForm({...form,coverageDate:e.target.value})}/></label>
        <label>Keutamaan<select value={form.priority} onChange={(e)=>setForm({...form,priority:e.target.value as typeof form.priority})}><option value="normal">Biasa</option><option value="high">Tinggi</option><option value="urgent">Segera</option></select></label>
        <label>Arahan editor<textarea rows={3} maxLength={4000} value={form.instructions} onChange={(e)=>setForm({...form,instructions:e.target.value})}/></label>
        <button className="button admin-primary-button" disabled={busy || journalists.length===0} type="submit">{busy?'Menyimpan…':'Agihkan tugasan'}</button>
        {journalists.length===0 && <p className="settings-footnote">Tiada wartawan aktif. Luluskan akaun wartawan melalui Pengurusan Pengguna dahulu.</p>}
      </form>
      {error && <p className="form-inline-error" role="alert">{error}</p>}{notice && <p className="form-inline-success" role="status">{notice}</p>}
    </section>
    <section className="admin-panel"><div className="admin-panel-head"><div><h2>Senarai tugasan</h2><p>{assignments.length} tugasan · data disegerakkan dengan Supabase</p></div><button className="button admin-secondary-button" type="button" onClick={()=>void refresh()}>Muat semula</button></div>
      {loading ? <p>Memuatkan tugasan…</p> : assignments.length===0 ? <p className="admin-empty-small">Belum ada tugasan. Cipta tugasan pertama di atas.</p> :
      <div className="admin-panel-list">{assignments.map((a)=><article className="team-member-row" key={a.id}><div><strong>{a.title}</strong><p>{a.reporterName || displayName(a.reporterId)} · {a.location} · {a.coverageDate}</p><small>{a.priority.toUpperCase()} · {a.category}</small></div><select aria-label={'Status '+a.title} disabled={busy} value={a.status} onChange={(e)=>void setStatus(a.id,e.target.value)}>{[['new','Baharu'],['in_coverage','Dalam liputan'],['submitted','Dihantar'],['pending_review','Menunggu semakan'],['revision','Pembetulan'],['approved','Diluluskan'],['completed','Selesai'],['cancelled','Dibatalkan']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></article>)}</div>}
    </section>
  </div>;
}

export function HomepageVisualManager() {
  const { articles, updateArticle } = useNewsroom();
  const [sections,setSections]=useState<HomepageSectionConfig[]>(createDefaultSections);
  const [published,setPublished]=useState<HomepageSectionConfig[]>([]);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  const [activeZone,setActiveZone]=useState<HomepageZone>('utama');

  useEffect(()=>{
    let live=true;
    jsonRequest('/api/editorial/homepage-layout')
      .then((data)=>{
        if(!live)return;
        const draft=data.draft?.sections;
        const liveSections=Array.isArray(draft)&&draft.length?draft as HomepageSectionConfig[]:createDefaultSections();
        setSections(liveSections);
        setPublished(Array.isArray(data.published?.sections)?data.published.sections as HomepageSectionConfig[]:[]);
      })
      .catch((cause)=>{if(live)setError(feedbackError(cause));})
      .finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[]);

  function patch(id:HomepageSectionId,values:Partial<HomepageSectionConfig>){
    setSections(current=>current.map(section=>section.id===id?{...section,...values}:section));
    setError('');setNotice('');
  }
  function togglePick(id:HomepageSectionId, slug:string, checked:boolean){
    const current=sections.find(section=>section.id===id)?.picks??[];
    if(checked && current.length>=8 && !current.includes(slug)){
      setError('Maksimum 8 artikel boleh dipilih untuk satu seksyen.');
      return;
    }
    patch(id,{picks:checked?[...current.filter(value=>value!==slug),slug]:current.filter(value=>value!==slug)});
  }
  function move(id:HomepageSectionId,delta:number){
    setSections(current=>{
      const section=current.find(item=>item.id===id);
      if(!section)return current;
      const zone=META_BY_ID[id].zone;
      const indexes=current.map((item,index)=>META_BY_ID[item.id].zone===zone?index:-1).filter(index=>index>=0);
      const local=indexes.indexOf(current.findIndex(item=>item.id===id));
      const target=local+delta;
      if(target<0||target>=indexes.length)return current;
      const next=[...current];
      const a=indexes[local],b=indexes[target];
      [next[a],next[b]]=[next[b],next[a]];
      return next;
    });
  }
  async function save(publish:boolean){
    setBusy(true);setError('');setNotice('');
    try{
      const result=await jsonRequest('/api/editorial/homepage-layout',{
        method:'PUT',headers:{'content-type':'application/json'},
        body:JSON.stringify({sections,publish}),
      });
      if(publish)setPublished(result.published?.sections??sections);
      setNotice(publish?'Susun atur muka hadapan sudah diterbitkan kepada pembaca.':'Draf susun atur berjaya disimpan.');
    }catch(cause){setError(feedbackError(cause));}
    finally{setBusy(false);}
  }
  async function toggleArticle(articleId:string, field:'lead'|'editorPick', value:boolean){
    setBusy(true);setError('');setNotice('');
    try{
      if(!await updateArticle(articleId,{[field]:value},field==='lead'?'Penempatan berita utama diubah oleh Ketua Editor.':'Pilihan editor muka hadapan diubah oleh Ketua Editor.')){
        throw new Error('Penempatan artikel gagal disimpan.');
      }
      setNotice('Penempatan artikel disimpan dan direkodkan.');
    }catch(cause){setError(feedbackError(cause));}
    finally{setBusy(false);}
  }

  const zoneTabs:Array<{id:HomepageZone;label:string}>=[
    {id:'grid',label:'Grid utama'},{id:'utama',label:'Aliran utama'},
    {id:'biro',label:'Biro'},{id:'sisi',label:'Bar sisi'},
  ];
  const visibleArticles=articles.filter(article=>article.status==='published');
  const zoneSections=sections.filter(section=>META_BY_ID[section.id].zone===activeZone);
  const publishedIds=new Set(published.map(section=>section.id));
  const changed=JSON.stringify(sections)!==JSON.stringify(published);

  return <div className="admin-module-stack">
    <section className="admin-panel">
      <div className="admin-panel-head">
        <div><h2>Kawalan susun atur muka hadapan</h2><p>Ini menggunakan struktur seksyen sebenar yang dibaca oleh muka hadapan Buletin Bukit Kepayang. Draf tidak mengubah paparan pembaca sehingga diterbitkan.</p></div>
        <button className="button admin-secondary-button" type="button" disabled={busy} onClick={()=>setSections(createDefaultSections())}>Pulihkan susun atur asal</button>
      </div>
      <div className="admin-filter-bar" role="tablist" aria-label="Zon muka hadapan">
        {zoneTabs.map(tab=><button key={tab.id} type="button" className={activeZone===tab.id?'button admin-primary-button':'button admin-secondary-button'} onClick={()=>setActiveZone(tab.id)}>{tab.label}</button>)}
      </div>
      {loading?<p>Memuatkan tetapan muka hadapan…</p>:<div className="admin-panel-list">
        {zoneSections.map((section)=>{
          const meta=META_BY_ID[section.id];
          const localIndex=zoneSections.findIndex(item=>item.id===section.id);
          const chosen=section.picks??[];
          return <article className="admin-panel" key={section.id}>
            <div className="admin-panel-head">
              <div><h3>{meta.label}</h3><p>{meta.hint}</p><small>{publishedIds.has(section.id)?'Ada salinan diterbitkan':'Belum ada rekod diterbitkan'}</small></div>
              <div className="team-member-actions">
                {meta.draggable&&<><button type="button" className="button admin-secondary-button" disabled={busy||localIndex===0} onClick={()=>move(section.id,-1)} aria-label={'Naikkan '+meta.label}>↑</button><button type="button" className="button admin-secondary-button" disabled={busy||localIndex===zoneSections.length-1} onClick={()=>move(section.id,1)} aria-label={'Turunkan '+meta.label}>↓</button></>}
              </div>
            </div>
            <div className="settings-page">
              <label className="toggle-field"><input type="checkbox" checked={section.visible} disabled={busy} onChange={event=>patch(section.id,{visible:event.target.checked})}/><span>Paparkan seksyen</span></label>
              <label className="toggle-field"><input type="checkbox" checked={section.removed} disabled={busy} onChange={event=>patch(section.id,{removed:event.target.checked,visible:!event.target.checked})}/><span>Buang daripada muka hadapan</span></label>
              {meta.canTitle&&<label>Tajuk paparan<input maxLength={100} value={section.title??''} disabled={busy} onChange={event=>patch(section.id,{title:event.target.value})}/></label>}
              {meta.canSubtitle&&<label>Subtajuk / keterangan<input maxLength={160} value={section.subtitle??''} disabled={busy} onChange={event=>patch(section.id,{subtitle:event.target.value})}/></label>}
              {meta.limitRange&&<label>Bilangan kandungan ({meta.limitRange[0]}–{meta.limitRange[1]})<input type="number" min={meta.limitRange[0]} max={meta.limitRange[1]} value={section.limit??meta.limitRange[1]} disabled={busy} onChange={event=>patch(section.id,{limit:Math.max(meta.limitRange![0],Math.min(meta.limitRange![1],Number(event.target.value)))})}/></label>}
              {meta.canToggleMedia&&<><label className="toggle-field"><input type="checkbox" checked={section.showImage!==false} disabled={busy} onChange={event=>patch(section.id,{showImage:event.target.checked})}/><span>Paparkan gambar</span></label><label className="toggle-field"><input type="checkbox" checked={section.showSummary!==false} disabled={busy} onChange={event=>patch(section.id,{showSummary:event.target.checked})}/><span>Paparkan ringkasan</span></label></>}
              {meta.canPickArticles&&<div className="settings-page"><strong>Pilih artikel untuk seksyen ini</strong>{visibleArticles.length===0?<p className="admin-empty-small">Belum ada artikel diterbitkan.</p>:visibleArticles.map(article=><label className="toggle-field" key={article.id}><input type="checkbox" checked={chosen.includes(article.slug)} disabled={busy} onChange={event=>togglePick(section.id,article.slug,event.target.checked)}/><span>{article.title}</span></label>)}</div>}
            </div>
          </article>;
        })}
      </div>}
      <div className="team-member-actions">
        <button className="button admin-secondary-button" type="button" disabled={busy||loading} onClick={()=>void save(false)}>Simpan draf</button>
        <button className="button admin-primary-button" type="button" disabled={busy||loading} onClick={()=>void save(true)}>Terbitkan susun atur</button>
      </div>
      {changed&&published.length>0&&<p className="settings-footnote">Ada perubahan berbanding susun atur yang diterbitkan.</p>}
      {error&&<p className="form-inline-error" role="alert">{error}</p>}{notice&&<p className="form-inline-success" role="status">{notice}</p>}
    </section>
    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Penempatan kandungan utama</h2><p>Tandakan artikel sebenar untuk Laporan Utama atau Pilihan Editor. Perubahan direkodkan dalam sejarah editorial.</p></div></div>
      <div className="admin-panel-list">
        {visibleArticles.slice(0,100).map(article=><article className="team-member-row" key={article.id}>
          <div><strong>{article.title}</strong><p>{article.category} · {article.reporterName}</p></div>
          <div className="team-member-actions">
            <label className="toggle-field"><input type="checkbox" checked={article.lead} disabled={busy} onChange={event=>void toggleArticle(article.id,'lead',event.target.checked)}/><span>Utama</span></label>
            <label className="toggle-field"><input type="checkbox" checked={article.editorPick} disabled={busy} onChange={event=>void toggleArticle(article.id,'editorPick',event.target.checked)}/><span>Pilihan editor</span></label>
          </div>
        </article>)}
        {!visibleArticles.length&&<p className="admin-empty-small">Belum ada artikel diterbitkan.</p>}
      </div>
    </section>
  </div>;
}

export function CommunityCalendar() {
  const { categories } = useNewsroom();
  const [events,setEvents]=useState<CalendarEvent[]>([]);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  const [form,setForm]=useState({title:'',description:'',startsAt:localDateTimeInput(86400000),endsAt:'',location:'',category:categories[0]?.slug??'berita-komuniti'});
  const refresh=useCallback(async()=>{const d=await jsonRequest('/api/editorial/calendar');setEvents(d.events??[]);},[]);
  useEffect(()=>{let live=true;refresh().catch(e=>{if(live)setError(feedbackError(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[refresh]);
  async function create(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');setNotice('');try{await jsonRequest('/api/editorial/calendar',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...form,startsAt:new Date(form.startsAt).toISOString(),endsAt:form.endsAt?new Date(form.endsAt).toISOString():null})});setForm(v=>({...v,title:'',description:'',location:''}));await refresh();setNotice('Acara disimpan sebagai draf. Terbitkan apabila butiran telah disahkan.');}catch(e){setError(feedbackError(e));}finally{setBusy(false);}}
  async function setStatus(id:string,status:string){setBusy(true);setError('');try{await jsonRequest('/api/editorial/calendar',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({id,status})});await refresh();setNotice(status==='published'?'Acara diterbitkan kepada pembaca.':'Status acara dikemas kini.');}catch(e){setError(feedbackError(e));}finally{setBusy(false);}}
  const ordered=[...events].sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
  return <div className="admin-module-stack">
    <section className="admin-panel"><div className="admin-panel-head"><div><h2>Daftar acara komuniti</h2><p>Acara disimpan berasingan daripada tugasan wartawan. Draf tidak dipaparkan kepada pembaca.</p></div></div>
      <form className="settings-page" onSubmit={create}>
        <label>Nama acara<input required maxLength={180} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
        <label>Penerangan<textarea rows={3} maxLength={4000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
        <label>Tarikh dan masa mula<input type="datetime-local" required value={form.startsAt} onChange={e=>setForm({...form,startsAt:e.target.value})}/></label>
        <label>Tarikh dan masa tamat<input type="datetime-local" value={form.endsAt} onChange={e=>setForm({...form,endsAt:e.target.value})}/></label>
        <label>Lokasi<input maxLength={240} value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/></label>
        <label>Kategori<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
        <button className="button admin-primary-button" disabled={busy} type="submit">Simpan acara</button>
      </form>
      {error&&<p className="form-inline-error" role="alert">{error}</p>}{notice&&<p className="form-inline-success" role="status">{notice}</p>}
    </section>
    <section className="admin-panel"><div className="admin-panel-head"><div><h2>Jadual komuniti</h2><p>{events.length} acara berdaftar · susunan kronologi</p></div><button className="button admin-secondary-button" onClick={()=>void refresh()}>Muat semula</button></div>
      {loading?<p>Memuatkan acara…</p>:ordered.length===0?<p className="admin-empty-small">Belum ada acara komuniti.</p>:<div className="admin-panel-list">{ordered.map(ev=><article className="team-member-row" key={ev.id}><div><strong>{ev.title}</strong><p>{new Date(ev.starts_at).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'})} · {ev.location||'Lokasi belum ditetapkan'}</p><small>{ev.category} · {ev.status}</small></div><select disabled={busy} value={ev.status} onChange={e=>void setStatus(ev.id,e.target.value)}><option value="draft">Draf</option><option value="published">Terbitkan</option><option value="cancelled">Batal</option></select></article>)}</div>}
    </section>
  </div>;
}

export function HeaderIdentityManager() {
  const [config,setConfig]=useState<IdentityConfig>(DEFAULT_IDENTITY);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{let live=true;jsonRequest('/api/editorial/site-identity').then(d=>{if(live&&d.draft)setConfig(d.draft as IdentityConfig);else if(live&&d.published)setConfig(d.published as IdentityConfig);}).catch(e=>{if(live)setError(feedbackError(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[]);
  function patch<K extends keyof IdentityConfig>(section:K, value:Partial<IdentityConfig[K]>) {
    setConfig(current=>({...current,[section]:{...current[section],...value}} as IdentityConfig));
    setError('');setNotice('');
  }
  async function save(publish:boolean){
    setBusy(true);setError('');setNotice('');
    try{
      const result=await jsonRequest('/api/editorial/site-identity',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({config,publish})});
      if(publish&&result.published)setConfig(result.published as IdentityConfig);
      setNotice(publish?'Identiti baharu diterbitkan kepada pembaca.':'Draf identiti disimpan; paparan pembaca belum berubah.');
    }catch(e){setError(feedbackError(e));}
    finally{setBusy(false);}
  }
  const numberInput=(label:string,value:number,min:number,max:number,step:number,onValue:(n:number)=>void)=>(
    <label>{label}<input type="number" min={min} max={max} step={step} value={value} disabled={busy} onChange={event=>onValue(Math.max(min,Math.min(max,Number(event.target.value))))}/></label>
  );
  return <div className="admin-module-stack">
    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Kawalan Identiti Penerbitan</h2><p>Semua tetapan mempunyai salinan draf dan salinan terbit. Perubahan hanya dilihat pembaca selepas diterbitkan.</p></div></div>
      {loading?<p>Memuatkan identiti…</p>:<>
        <section className="admin-panel">
          <div className="admin-panel-head"><div><h3>Logo rasmi</h3><p>Gunakan fail jenama sedia ada dalam portal atau URL HTTPS yang disahkan.</p></div></div>
          <div className="settings-page">
            <label>Laluan / URL logo<input value={config.logo.src} disabled={busy} onChange={e=>patch('logo',{src:e.target.value,fileName:e.target.value.split('/').pop()||'logo'})}/></label>
            {numberInput('Tinggi logo desktop (px)',config.logo.heightDesktop,24,180,1,n=>patch('logo',{heightDesktop:n}))}
            {numberInput('Tinggi logo mudah alih (px)',config.logo.heightMobile,20,120,1,n=>patch('logo',{heightMobile:n}))}
            {numberInput('Jarak tepi logo (px)',config.logo.gap,0,48,1,n=>patch('logo',{gap:n}))}
            {numberInput('Kelegapan plat putih logo (%)',config.logo.plate,0,100,1,n=>patch('logo',{plate:n}))}
            <label className="toggle-field"><input type="checkbox" checked={config.logo.visible} disabled={busy} onChange={e=>patch('logo',{visible:e.target.checked})}/><span>Paparkan logo</span></label>
          </div>
          {config.logo.src&&<div style={{padding:16,background:'#e8eae6',display:'flex',justifyContent:'center',alignItems:'center'}}><img src={config.logo.src} alt="Pratonton logo BBK" style={{height:Math.min(config.logo.heightDesktop,92),maxWidth:'80%',objectFit:'contain',padding:6,background:`rgba(255,255,255,${config.logo.plate/100})`}}/></div>}
        </section>
        <section className="admin-panel">
          <div className="admin-panel-head"><div><h3>Banner / artwork masthead</h3><p>Kawal imej latar masthead Buletin Bukit Kepayang, fokus, lebar, ketinggian dan kelegapan.</p></div></div>
          <div className="settings-page">
            <label>Laluan / URL banner<input value={config.banner.src} disabled={busy} onChange={e=>patch('banner',{src:e.target.value,fileName:e.target.value.split('/').pop()||'banner'})}/></label>
            {numberInput('Fokus mendatar (%)',config.banner.focusX,0,100,1,n=>patch('banner',{focusX:n}))}
            {numberInput('Fokus menegak (%)',config.banner.focusY,0,100,1,n=>patch('banner',{focusY:n}))}
            {numberInput('Lebar desktop (%)',config.banner.widthDesktop,20,100,1,n=>patch('banner',{widthDesktop:n}))}
            {numberInput('Lebar mudah alih (%)',config.banner.widthMobile,20,100,1,n=>patch('banner',{widthMobile:n}))}
            {numberInput('Tinggi desktop (px, 0 = automatik)',config.banner.heightDesktop,0,500,1,n=>patch('banner',{heightDesktop:n}))}
            {numberInput('Tinggi mudah alih (px, 0 = automatik)',config.banner.heightMobile,0,400,1,n=>patch('banner',{heightMobile:n}))}
            {numberInput('Kelegapan banner (%)',config.banner.opacity,0,100,1,n=>patch('banner',{opacity:n}))}
            <label className="toggle-field"><input type="checkbox" checked={config.banner.visible} disabled={busy} onChange={e=>patch('banner',{visible:e.target.checked})}/><span>Paparkan banner</span></label>
          </div>
          {config.banner.src&&<div style={{height:130,position:'relative',overflow:'hidden',background:'#e8eae6'}}><img src={config.banner.src} alt="Pratonton banner Buletin Bukit Kepayang" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',objectPosition:`${config.banner.focusX}% ${config.banner.focusY}%`,opacity:config.banner.opacity/100}}/></div>}
        </section>
        <section className="admin-panel">
          <div className="admin-panel-head"><div><h3>Masthead dan tipografi</h3><p>Kawal gaya tulisan BULETIN BUKIT KEPAYANG di bahagian atas portal.</p></div></div>
          <div className="settings-page">
            {numberInput('Saiz desktop (rem)',config.masthead.sizeDesktop,1,5,0.05,n=>patch('masthead',{sizeDesktop:n}))}
            {numberInput('Saiz mudah alih (rem)',config.masthead.sizeMobile,0.7,3,0.05,n=>patch('masthead',{sizeMobile:n}))}
            <label>Ketebalan fon<select value={config.masthead.weight} disabled={busy} onChange={e=>patch('masthead',{weight:Number(e.target.value) as IdentityConfig['masthead']['weight']})}>{[400,600,700,800,900].map(weight=><option key={weight} value={weight}>{weight}</option>)}</select></label>
            {numberInput('Jarak huruf (em)',config.masthead.letterSpacing,-0.1,0.2,0.001,n=>patch('masthead',{letterSpacing:n}))}
            <label>Warna tulisan<input type="color" value={config.masthead.color} disabled={busy} onChange={e=>patch('masthead',{color:e.target.value})}/></label>
            {numberInput('Kelegapan plat tulisan (%)',config.masthead.plate,0,100,1,n=>patch('masthead',{plate:n}))}
            <label>Jenis fon<select value={config.masthead.fontFamily} disabled={busy} onChange={e=>patch('masthead',{fontFamily:e.target.value as IdentityConfig['masthead']['fontFamily']})}>{FONT_PILIHAN.map(f=><option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
            <label>Penjajaran<select value={config.masthead.align} disabled={busy} onChange={e=>patch('masthead',{align:e.target.value as 'left'|'center'})}><option value="left">Kiri</option><option value="center">Tengah</option></select></label>
          </div>
          <div style={{padding:20,background:'#f4f5f1',color:config.masthead.color,textAlign:config.masthead.align,fontSize:config.masthead.sizeDesktop+'rem',fontWeight:config.masthead.weight,letterSpacing:config.masthead.letterSpacing,fontFamily:config.masthead.fontFamily}}><strong>BULETIN BUKIT KEPAYANG</strong></div>
        </section>
        <section className="admin-panel">
          <div className="admin-panel-head"><div><h3>Slogan portal</h3><p>Kawal saiz, warna dan gaya slogan sedia ada.</p></div></div>
          <div className="settings-page">
            {numberInput('Saiz slogan desktop (rem)',config.slogan.sizeDesktop,0.4,2,0.025,n=>patch('slogan',{sizeDesktop:n}))}
            {numberInput('Saiz slogan mudah alih (rem)',config.slogan.sizeMobile,0.4,2,0.025,n=>patch('slogan',{sizeMobile:n}))}
            <label>Warna slogan<input type="color" value={config.slogan.color} disabled={busy} onChange={e=>patch('slogan',{color:e.target.value})}/></label>
            <label className="toggle-field"><input type="checkbox" checked={config.slogan.visible} disabled={busy} onChange={e=>patch('slogan',{visible:e.target.checked})}/><span>Paparkan slogan</span></label>
            <label className="toggle-field"><input type="checkbox" checked={config.slogan.italic} disabled={busy} onChange={e=>patch('slogan',{italic:e.target.checked})}/><span>Gaya condong (italic)</span></label>
          </div>
        </section>
        <div className="team-member-actions"><button type="button" className="button admin-secondary-button" disabled={busy} onClick={()=>void save(false)}>Simpan draf</button><button type="button" className="button admin-primary-button" disabled={busy} onClick={()=>void save(true)}>Terbitkan identiti</button></div>
      </>}
      {error&&<p className="form-inline-error" role="alert">{error}</p>}{notice&&<p className="form-inline-success" role="status">{notice}</p>}
    </section>
  </div>;
}

export function AnalyticsDashboard() {
  type Breakdown = { source?: string; country?: string; device?: string; views: number };
  type AnalyticsData = {
    periodDays: number; pageViews: number; uniqueVisitors: number; articleViews: number; shares: number;
    truncated: boolean;
    topPages: Array<{path:string;views:number}>;
    topArticles: Array<{slug:string;views:number}>;
    sources: Breakdown[]; countries: Breakdown[]; devices: Breakdown[];
    dailyViews: Array<{date:string;views:number}>;
  };
  const [days,setDays]=useState(30);
  const [data,setData]=useState<AnalyticsData>();
  const [error,setError]=useState(''),[loading,setLoading]=useState(true);
  const refresh=useCallback(()=>{setLoading(true);setError('');return jsonRequest(`/api/analytics?days=${days}`).then(setData).catch(e=>setError(feedbackError(e))).finally(()=>setLoading(false));},[days]);
  useEffect(()=>{void refresh();},[refresh]);
  const sourceNames:Record<string,string>={direct:'Terus / tiada rujukan',facebook:'Facebook',instagram:'Instagram',whatsapp:'WhatsApp',google:'Google',bing:'Bing',youtube:'YouTube',x:'X / Twitter',other:'Laman lain',unknown:'Belum direkodkan'};
  const countryNames:Record<string,string>={MY:'Malaysia',SG:'Singapura',ID:'Indonesia',BN:'Brunei',TH:'Thailand',US:'Amerika Syarikat',GB:'United Kingdom'};
  const deviceNames:Record<string,string>={mobile:'Telefon',tablet:'Tablet',desktop:'Komputer',unknown:'Tidak diketahui'};
  const maxDaily=Math.max(1,...(data?.dailyViews??[]).map(d=>d.views));
  const breakdown=(items:Breakdown[],key:'source'|'country'|'device',names:Record<string,string>)=><div className="admin-panel-list">{items.length?items.map((item)=>{const label=String(item[key]??'unknown');const pct=data?.pageViews?Math.round(item.views/data.pageViews*100):0;return <div className="mini-message" key={label}><strong>{names[label]??label}</strong><span>{item.views.toLocaleString('ms-MY')} paparan · {pct}%</span></div>}):<p className="admin-empty-small">Belum ada data untuk tempoh ini.</p>}</div>;
  return <div className="admin-module-stack">
    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Prestasi pembaca BBK</h2><p>Statistik bacaan portal, sumber trafik dan profil umum pembaca. Tiada nama atau alamat IP disimpan.</p></div>
        <div className="admin-panel-actions"><select aria-label="Tempoh analitik" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>7 hari</option><option value={30}>30 hari</option><option value={90}>90 hari</option></select><button className="button admin-secondary-button" onClick={()=>void refresh()}>Muat semula</button></div>
      </div>
      {loading?<p>Memuatkan statistik…</p>:data?<>
        <div className="admin-stat-grid">
          <div className="admin-stat-card green"><div><span>Jumlah paparan</span><strong>{data.pageViews.toLocaleString('ms-MY')}</strong><small>Halaman + artikel</small></div></div>
          <div className="admin-stat-card slate"><div><span>Pelawat unik (anggaran)</span><strong>{data.uniqueVisitors.toLocaleString('ms-MY')}</strong><small>Pelayar/peranti berbeza</small></div></div>
          <div className="admin-stat-card gold"><div><span>Paparan artikel</span><strong>{data.articleViews.toLocaleString('ms-MY')}</strong><small>Artikel berita</small></div></div>
          <div className="admin-stat-card slate"><div><span>Perkongsian direkodkan</span><strong>{data.shares.toLocaleString('ms-MY')}</strong><small>Event perkongsian</small></div></div>
        </div>
        {data.truncated&&<p className="form-inline-error" role="status">Data mencapai had bacaan 20,000 rekod. Angka mungkin lebih rendah daripada jumlah sebenar.</p>}
        <div className="overview-secondary-grid">
          <section className="admin-panel"><h3>Sumber trafik</h3>{breakdown(data.sources,'source',sourceNames)}</section>
          <section className="admin-panel"><h3>Lokasi pembaca mengikut negara</h3>{breakdown(data.countries,'country',countryNames)}</section>
          <section className="admin-panel"><h3>Jenis peranti</h3>{breakdown(data.devices,'device',deviceNames)}</section>
          <section className="admin-panel"><h3>Artikel paling popular</h3>{data.topArticles.length?data.topArticles.map(a=><div className="mini-message" key={a.slug}><strong>{a.slug}</strong><span>{a.views.toLocaleString('ms-MY')} paparan artikel</span></div>):<p className="admin-empty-small">Belum ada data artikel.</p>}</section>
        </div>
        <section className="admin-panel"><h3>Halaman paling banyak dibaca</h3>{data.topPages.length?data.topPages.map(p=><div className="mini-message" key={p.path}><strong>{p.path}</strong><span>{p.views.toLocaleString('ms-MY')} paparan</span></div>):<p className="admin-empty-small">Belum ada data halaman.</p>}</section>
        <section className="admin-panel"><h3>Trend paparan harian</h3><p className="admin-muted">Mengikut tarikh UTC; jumlah termasuk paparan halaman dan artikel.</p>
          <div className="analytics-daily-bars">{data.dailyViews.map(d=><div className="analytics-daily-row" key={d.date}><span>{d.date}</span><div className="analytics-daily-track"><i style={{width:`${Math.max(2,d.views/maxDaily*100)}%`}} /></div><strong>{d.views.toLocaleString('ms-MY')}</strong></div>)}</div>
        </section>
      </>:null}
      {error&&<p className="form-inline-error" role="alert">{error}</p>}
      <p className="admin-muted">Nota: pelawat unik ialah anggaran berdasarkan ID rawak dalam pelayar. Ia bukan bilangan manusia yang disahkan. Data lama sebelum naik taraf mungkin tidak mempunyai sumber, negara atau jenis peranti.</p>
    </section>
  </div>;
}

export function InboxManager() {
  const [messages,setMessages]=useState<InboxMessage[]>([]);
  const [communications,setCommunications]=useState<Communication[]>([]);
  const [selected,setSelected]=useState('');
  const [status,setStatus]=useState<'open'|'reviewing'|'resolved'>('open');
  const [eventType,setEventType]=useState<'internal_note'|'public_reply'|'status_change'>('internal_note');
  const [note,setNote]=useState('');
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  const refresh=useCallback(async()=>{const d=await jsonRequest('/api/editorial/inbox');setMessages(d.messages??[]);setCommunications(d.communications??[]);},[]);
  useEffect(()=>{let live=true;refresh().catch(e=>{if(live)setError(feedbackError(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[refresh]);
  const active=messages.find(m=>m.id===selected)??messages[0];
  async function submit(e:React.FormEvent){e.preventDefault();if(!active)return;setBusy(true);setError('');setNotice('');try{await jsonRequest('/api/editorial/inbox',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:active.id,status,eventType,note})});setNote('');await refresh();setNotice(eventType==='public_reply'?'Balasan awam direkodkan.':'Catatan/status direkodkan.');}catch(e){setError(feedbackError(e));}finally{setBusy(false);}}
  useEffect(()=>{if(active){setSelected(active.id);setStatus(active.status);}},[active?.id,active?.status]);
  return <div className="admin-module-stack">
    <section className="admin-panel"><div className="admin-panel-head"><div><h2>Peti mesej komuniti</h2><p>Aduan, pembetulan dan maklum balas pembaca yang disimpan dalam pangkalan data.</p></div><button className="button admin-secondary-button" onClick={()=>void refresh()}>Muat semula</button></div>
      {loading?<p>Memuatkan mesej…</p>:messages.length===0?<p className="admin-empty-small">Tiada mesej masuk.</p>:<div className="overview-secondary-grid"><div className="admin-panel-list">{messages.map(m=><button key={m.id} type="button" className="review-queue-item" onClick={()=>{setSelected(m.id);setStatus(m.status);}}><span className="queue-icon">{m.status==='resolved'?'✓':'✉'}</span><span><strong>{m.subject}</strong><span>{m.reference_number} · {m.name} · {m.status}</span></span></button>)}</div>
      {active&&<section className="admin-panel"><h3>{active.subject}</h3><p><strong>{active.name}</strong> · {active.contact}</p><p>{active.message}</p><small>{active.reference_number} · {new Date(active.created_at).toLocaleString('ms-MY')}</small>
        <div className="admin-panel-list">{communications.filter(c=>c.complaint_id===active.id).map(c=><article className="mini-message" key={c.id}><strong>{c.event_type.replaceAll('_',' ')} · {c.visibility}</strong><span>{c.body}</span><small>{c.actor_role} · {new Date(c.created_at).toLocaleString('ms-MY')}</small></article>)}</div>
        <form className="settings-page" onSubmit={submit}><label htmlFor="bbk-inbox-status">Status<select id="bbk-inbox-status" value={status} onChange={e=>setStatus(e.target.value as typeof status)}><option value="open">Terbuka</option><option value="reviewing">Dalam tindakan</option><option value="resolved">Selesai</option></select></label><label htmlFor="bbk-inbox-action">Tindakan<select id="bbk-inbox-action" value={eventType} onChange={e=>setEventType(e.target.value as typeof eventType)}><option value="internal_note">Nota dalaman</option><option value="public_reply">Balasan kepada pengadu</option><option value="status_change">Rekod perubahan status</option></select></label><label htmlFor="bbk-inbox-note">Catatan / balasan<textarea id="bbk-inbox-note" required rows={4} maxLength={4000} value={note} onChange={e=>setNote(e.target.value)} /></label><button className="button admin-primary-button" disabled={busy} type="submit">Simpan tindakan</button></form>
      </section>}</div>}
      {error&&<p className="form-inline-error" role="alert">{error}</p>}{notice&&<p className="form-inline-success" role="status">{notice}</p>}
    </section>
  </div>;
}
