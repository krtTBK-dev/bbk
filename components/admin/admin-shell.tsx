'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { AlertTriangle, BellRing, CircleUserRound, ClipboardCheck, Files, LayoutDashboard, LayoutTemplate, Library, LogOut, Menu, MessageSquareText, UserRoundCog, UsersRound, X } from 'lucide-react';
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
import { ComplaintInbox } from './complaint-inbox';
import { HomepageVisualManager } from './homepage-visual-manager';

export type AdminModule = 'overview' | 'review' | 'complaints' | 'publications' | 'media' | 'site-content' | 'homepage' | 'team' | 'profile';
type EditorialProfile = { displayName: string; email: string; role: 'chief_editor' | 'assistant_chief_editor' };

const nav: Array<{ id: AdminModule; label: string; icon: React.ElementType }> = [
  { id: 'overview', label: 'Newsroom', icon: LayoutDashboard },
  { id: 'review', label: 'Semakan editorial', icon: ClipboardCheck },
  { id: 'complaints', label: 'Aduan & maklum balas', icon: MessageSquareText },
  { id: 'publications', label: 'Artikel', icon: Files },
  { id: 'media', label: 'Media', icon: Library },
  { id: 'site-content', label: 'Portal', icon: BellRing },
  { id: 'homepage', label: 'Muka hadapan', icon: LayoutTemplate },
  { id: 'team', label: 'Pasukan editorial', icon: UsersRound },
  { id: 'profile', label: 'Profil & akses', icon: UserRoundCog },
];

const titles: Record<AdminModule, { title: string; subtitle: string }> = {
  overview: { title: 'Newsroom', subtitle: 'Rekod editorial daripada backend.' },
  review: { title: 'Semakan editorial', subtitle: 'Semak fakta dan keputusan editor.' },
  complaints: { title: 'Aduan & maklum balas', subtitle: 'Urus aduan penduduk dan rekod komunikasi sulit.' },
  publications: { title: 'Artikel', subtitle: 'Draf, penerbitan dan sejarah editorial.' },
  media: { title: 'Media', subtitle: 'Pustaka dan muat naik media.' },
  'site-content': { title: 'Kandungan portal', subtitle: 'Tetapan penerbitan dan pengumuman awam.' },
  homepage: { title: 'Pengurus muka hadapan', subtitle: 'Susun, pilih dan terbitkan paparan halaman utama.' },
  team: { title: 'Pasukan editorial', subtitle: 'Jemput, lulus dan urus akaun editorial.' },
  profile: { title: 'Profil & akses', subtitle: 'Profil dan status editor yang disahkan.' },
};

export function AdminShell({ initialProfile, advancedRbacEnabled = false }: { initialProfile: EditorialProfile; advancedRbacEnabled?: boolean }) {
  const { articles, storageError, backendAvailability, retryBackend } = useNewsroom();
  const visibleNav = advancedRbacEnabled ? nav : nav.filter((item) => item.id !== 'team');
  const [profile, setProfile] = useState(initialProfile);
  const [module, setModule] = useState<AdminModule>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newComplaints, setNewComplaints] = useState(0);
  const pendingCount = articles.filter((article) => article.status === 'pending_review').length;
  const updateProfile = useCallback((next: EditorialProfile) => setProfile(next), []);

  function navigate(next: AdminModule) {
    setModule(next);
    setSidebarOpen(false);
  }

  return (
    <div className="admin-shell">
      <aside className={cx('admin-sidebar', sidebarOpen && 'open')}>
        <div className="admin-sidebar-brand"><Link href="/" className="admin-wordmark"><span>BERITA</span><strong>BUKIT KEPAYANG</strong></Link><span className="admin-environment">EDITOR</span><button className="admin-mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Tutup menu"><X /></button></div>
        <nav className="admin-nav">{visibleNav.map((item) => <div key={item.id}><button className={cx(module === item.id && 'active')} onClick={() => navigate(item.id)}><item.icon size={18} /><span>{item.label}</span>{item.id === 'review' && pendingCount > 0 && <b>{pendingCount}</b>}{item.id === 'complaints' && newComplaints > 0 && <b>{newComplaints}</b>}</button></div>)}</nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-session-note"><span>Log masuk sebagai</span><strong>{profile.displayName}</strong><em>{profile.role === 'chief_editor' ? 'Ketua Editor' : 'Penolong Ketua Editor'} · Supabase Auth</em></div>
          <Link href="/" className="view-portal-link">← Lihat portal pembaca</Link>
        </div>
      </aside>
      {sidebarOpen && <button className="admin-sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Tutup navigasi" />}
      <div className="admin-workspace">
        <header className="admin-topbar">
          <button className="admin-menu-button" onClick={() => setSidebarOpen(true)} aria-label="Buka menu"><Menu size={21} /></button>
          <div className="admin-topbar-title"><h1>{titles[module].title}</h1><p>{titles[module].subtitle}</p></div>
          <div className="admin-topbar-actions"><button type="button" className="admin-notification" aria-label={`${newComplaints} aduan baharu`} onClick={() => navigate('complaints')}><BellRing size={19} />{newComplaints > 0 && <span>{newComplaints}</span>}</button><button type="button" className="admin-role-identity" onClick={() => navigate('profile')}><CircleUserRound size={23} /><div><strong>{profile.displayName}</strong><span>{profile.role === 'chief_editor' ? 'Ketua Editor' : 'Penolong Ketua Editor'} · disahkan</span></div></button><form action={signOutAction}><button className="admin-logout" type="submit" title="Log keluar"><LogOut size={18} /></button></form></div>
        </header>
        {backendAvailability === 'loading' && <div className="admin-storage-error" role="status">Memuatkan data editorial daripada Supabase…</div>}
        {backendAvailability === 'unavailable'
          ? <div className="admin-storage-error" role="alert"><AlertTriangle size={16} />{storageError || 'Backend editorial tidak tersedia.'}<button type="button" onClick={retryBackend}>Cuba lagi</button></div>
          : storageError && <div className="admin-storage-error" role="alert"><AlertTriangle size={16} />{storageError}</div>}
        <div className="admin-content">
          {module === 'overview' && <NewsroomOverview onNavigate={navigate} />}
          {module === 'review' && <EditorialReview onNavigate={navigate} />}
          {module === 'complaints' && <ComplaintInbox onCountChange={setNewComplaints} />}
          {module === 'publications' && <PublicationManager />}
          {module === 'media' && <MediaLibrary />}
          {module === 'site-content' && <SiteContentManager />}
          {module === 'homepage' && <HomepageVisualManager />}
          {module === 'team' && advancedRbacEnabled && <EditorialTeamManager role={profile.role} />}
          {module === 'profile' && <EditorialProfileManager initialProfile={profile} onProfileChange={updateProfile} />}
        </div>
      </div>
    </div>
  );
}
