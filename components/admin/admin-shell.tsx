'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import {
  AlertTriangle, BellRing, CalendarDays, CircleUserRound, ClipboardCheck,
  Files, Home, Image, LayoutDashboard, LogOut, Menu, MessageSquare,
  Settings, ShieldCheck, UsersRound, ChartNoAxesCombined, X, Store,
} from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { cx } from '@/lib/utils';
import { signOutAction } from '@/app/auth/actions';
import { NewsroomOverview } from './overview';
import { SiteContentManager } from './site-content';
import { EditorialReview } from './editorial-review';
import { PublicationManager } from './publications';
import { MediaLibrary } from './media-library';
import { EditorialProfileManager } from './editorial-profile';
import { EditorialTeamManager } from './editorial-team';
import { AssignmentDesk, HomepageVisualManager, HeaderIdentityManager, CommunityCalendar, AnalyticsDashboard, InboxManager } from './product-modules';
import { BusinessDirectoryManager } from './business-directory-manager';

export type AdminModule = 'overview'|'assignments'|'review'|'homepage'|'identity'|'calendar'|'publications'|'media'|'announcements'|'analytics'|'inbox'|'team'|'businesses'|'settings';
type EditorialProfile = { displayName: string; email: string; role: 'chief_editor' | 'assistant_chief_editor' };

const nav: Array<{ id: AdminModule; label: string; icon: React.ElementType }> = [
  { id:'overview', label:'Newsroom Overview', icon:LayoutDashboard },
  { id:'assignments', label:'Assignment Desk', icon:ClipboardCheck },
  { id:'review', label:'Editorial Review', icon:ShieldCheck },
  { id:'homepage', label:'Homepage Visual Manager', icon:Home },
  { id:'identity', label:'Header & Identiti Laman', icon:Image },
  { id:'calendar', label:'Kalendar Komuniti', icon:CalendarDays },
  { id:'publications', label:'Publication Manager', icon:Files },
  { id:'media', label:'Media Library', icon:Image },
  { id:'announcements', label:'Pengumuman Penting', icon:BellRing },
  { id:'analytics', label:'Analytics', icon:ChartNoAxesCombined },
  { id:'inbox', label:'Peti Mesej', icon:MessageSquare },
  { id:'businesses', label:'Direktori Perniagaan', icon:Store },
  { id:'team', label:'Pengurusan Pengguna', icon:UsersRound },
  { id:'settings', label:'Tetapan & Organisasi', icon:Settings },
];
const titles: Record<AdminModule,{title:string;subtitle:string}> = {
 overview:{title:'Newsroom Overview',subtitle:'Ringkasan aktiviti dan status operasi editorial.'},
 assignments:{title:'Assignment Desk',subtitle:'Agihan tugasan, wartawan dan tarikh liputan.'},
 review:{title:'Editorial Review',subtitle:'Semakan laporan, pembetulan dan kelulusan.'},
 homepage:{title:'Homepage Visual Manager',subtitle:'Susun bahagian muka hadapan dan berita pilihan.'},
 identity:{title:'Header & Identiti Laman',subtitle:'Urus logo organisasi BBK, banner dan masthead Buletin Bukit Kepayang.'},
 calendar:{title:'Kalendar Komuniti',subtitle:'Daftar, susun dan terbitkan acara komuniti.'},
 publications:{title:'Publication Manager',subtitle:'Draf, jadual, penerbitan dan arkib artikel.'},
 media:{title:'Media Library',subtitle:'Pustaka foto, poster dan video editorial.'},
 announcements:{title:'Pengumuman Penting',subtitle:'Kawal pengumuman yang dipaparkan kepada pembaca.'},
 analytics:{title:'Analytics',subtitle:'Pantau bacaan portal dan artikel popular.'},
 inbox:{title:'Peti Mesej',subtitle:'Urus aduan, pembetulan dan maklum balas komuniti.'},
 businesses:{title:'Direktori Perniagaan',subtitle:'Semak permohonan, sahkan dan urus penyenaraian perniagaan.'},
 team:{title:'Pengurusan Pengguna',subtitle:'Urus wartawan, jemputan dan akses newsroom.'},
 settings:{title:'Tetapan & Organisasi',subtitle:'Tetapan penerbitan, kategori dan profil Ketua Editor.'},
};

export function AdminShell({ initialProfile }: { initialProfile: EditorialProfile }) {
  const { articles, storageError, backendAvailability, retryBackend } = useNewsroom();
  const [profile,setProfile] = useState(initialProfile);
  const [module,setModule] = useState<AdminModule>('overview');
  const [sidebarOpen,setSidebarOpen] = useState(false);
  const pendingCount = articles.filter((article)=>article.status==='pending_review').length;
  const updateProfile = useCallback((next:EditorialProfile)=>setProfile(next),[]);
  function navigate(next:AdminModule){setModule(next);setSidebarOpen(false);}
  return <div className="admin-shell">
    <aside className={cx('admin-sidebar',sidebarOpen&&'open')}>
      <div className="admin-sidebar-brand"><Link href="/" className="admin-wordmark"><span>BULETIN</span><strong>BUKIT KEPAYANG</strong></Link><span className="admin-environment">EDITOR</span><button className="admin-mobile-close" onClick={()=>setSidebarOpen(false)} aria-label="Tutup menu"><X/></button></div>
      <nav className="admin-nav">{nav.map(item=><div key={item.id}><button className={cx(module===item.id&&'active')} onClick={()=>navigate(item.id)}><item.icon size={18}/><span>{item.label}</span>{item.id==='review'&&pendingCount>0&&<b>{pendingCount}</b>}</button></div>)}</nav>
      <div className="admin-sidebar-bottom"><div className="admin-session-note"><span>Log masuk sebagai</span><strong>{profile.displayName}</strong><em>{profile.role==='chief_editor'?'Ketua Editor':'Penolong Ketua Editor'} · Supabase Auth</em></div><Link href="/" className="view-portal-link">← Lihat portal pembaca</Link></div>
    </aside>
    {sidebarOpen&&<button className="admin-sidebar-backdrop" onClick={()=>setSidebarOpen(false)} aria-label="Tutup navigasi"/>}
    <div className="admin-workspace">
      <header className="admin-topbar">
        <button className="admin-menu-button" onClick={()=>setSidebarOpen(true)} aria-label="Buka menu"><Menu size={21}/></button>
        <div className="admin-topbar-title"><h1>{titles[module].title}</h1><p>{titles[module].subtitle}</p></div>
        <div className="admin-topbar-actions"><div className="admin-notification"><BellRing size={19}/>{pendingCount>0&&<span>{pendingCount}</span>}</div><button type="button" className="admin-role-identity" onClick={()=>navigate('settings')}><CircleUserRound size={23}/><div><strong>{profile.displayName}</strong><span>{profile.role==='chief_editor'?'Ketua Editor':'Penolong Ketua Editor'} · disahkan</span></div></button><form action={signOutAction}><button className="admin-logout" type="submit" title="Log keluar"><LogOut size={18}/></button></form></div>
      </header>
      {backendAvailability==='loading'&&<div className="admin-storage-error" role="status">Memuatkan data editorial daripada Supabase…</div>}
      {backendAvailability==='unavailable'?<div className="admin-storage-error" role="alert"><AlertTriangle size={16}/>{storageError||'Backend editorial tidak tersedia.'}<button type="button" onClick={retryBackend}>Cuba lagi</button></div>:storageError&&<div className="admin-storage-error" role="alert"><AlertTriangle size={16}/>{storageError}</div>}
      <div className="admin-content">
        {module==='overview'&&<NewsroomOverview onNavigate={navigate}/>}
        {module==='assignments'&&<AssignmentDesk/>}
        {module==='review'&&<EditorialReview onNavigate={navigate}/>}
        {module==='homepage'&&<HomepageVisualManager/>}
        {module==='identity'&&<HeaderIdentityManager/>}
        {module==='calendar'&&<CommunityCalendar/>}
        {module==='publications'&&<PublicationManager/>}
        {module==='media'&&<MediaLibrary/>}
        {module==='announcements'&&<SiteContentManager view="announcements"/>}
        {module==='analytics'&&<AnalyticsDashboard/>}
        {module==='inbox'&&<InboxManager/>}
        {module==='businesses'&&<BusinessDirectoryManager/>}
        {module==='team'&&<EditorialTeamManager role={profile.role}/>}
        {module==='settings'&&<><SiteContentManager view="settings"/><EditorialProfileManager initialProfile={profile} onProfileChange={updateProfile}/></>}
      </div>
    </div>
  </div>;
}
