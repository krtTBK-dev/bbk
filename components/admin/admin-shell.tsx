'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, BellRing, CircleUserRound, ClipboardCheck, Files, LayoutDashboard, Library, LogOut, Menu, X } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { cx } from '@/lib/utils';
import { signOutAction } from '@/app/auth/actions';
import { NewsroomOverview } from './overview';
import { SiteContentManager } from './site-content';
import { EditorialReview } from './editorial-review';
import { PublicationManager } from './publications';
import { MediaLibrary } from './media-library';

export type AdminModule = 'overview' | 'review' | 'publications' | 'media' | 'site-content';

const nav: Array<{ id: AdminModule; label: string; icon: React.ElementType }> = [
  { id: 'overview', label: 'Newsroom', icon: LayoutDashboard },
  { id: 'review', label: 'Semakan editorial', icon: ClipboardCheck },
  { id: 'publications', label: 'Artikel', icon: Files },
  { id: 'media', label: 'Media', icon: Library },
  { id: 'site-content', label: 'Portal', icon: BellRing },
];

const titles: Record<AdminModule, { title: string; subtitle: string }> = {
  overview: { title: 'Newsroom', subtitle: 'Rekod editorial daripada backend.' },
  review: { title: 'Semakan editorial', subtitle: 'Semak fakta dan keputusan Ketua Editor.' },
  publications: { title: 'Artikel', subtitle: 'Draf, penerbitan dan sejarah editorial.' },
  media: { title: 'Media', subtitle: 'Pustaka dan muat naik media.' },
  'site-content': { title: 'Kandungan portal', subtitle: 'Tetapan penerbitan dan pengumuman awam.' },
};

export function AdminShell() {
  const { articles, storageError } = useNewsroom();
  const [module, setModule] = useState<AdminModule>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pendingCount = articles.filter((article) => article.status === 'pending_review').length;

  function navigate(next: AdminModule) {
    setModule(next);
    setSidebarOpen(false);
  }

  return (
    <div className="admin-shell">
      <aside className={cx('admin-sidebar', sidebarOpen && 'open')}>
        <div className="admin-sidebar-brand"><Link href="/" className="admin-wordmark"><span>BERITA</span><strong>BUKIT KEPAYANG</strong></Link><span className="admin-environment">EDITOR</span><button className="admin-mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Tutup menu"><X /></button></div>
        <nav className="admin-nav">{nav.map((item) => <div key={item.id}><button className={cx(module === item.id && 'active')} onClick={() => navigate(item.id)}><item.icon size={18} /><span>{item.label}</span>{item.id === 'review' && pendingCount > 0 && <b>{pendingCount}</b>}</button></div>)}</nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-session-note"><span>Log masuk sebagai</span><strong>Ketua Editor</strong><em>Supabase Auth</em></div>
          <Link href="/" className="view-portal-link">← Lihat portal pembaca</Link>
        </div>
      </aside>
      {sidebarOpen && <button className="admin-sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Tutup navigasi" />}
      <div className="admin-workspace">
        <header className="admin-topbar">
          <button className="admin-menu-button" onClick={() => setSidebarOpen(true)} aria-label="Buka menu"><Menu size={21} /></button>
          <div className="admin-topbar-title"><h1>{titles[module].title}</h1><p>{titles[module].subtitle}</p></div>
          <div className="admin-topbar-actions"><div className="admin-notification"><BellRing size={19} />{pendingCount > 0 && <span>{pendingCount}</span>}</div><div className="admin-role-identity"><CircleUserRound size={23} /><div><strong>Ketua Editor</strong><span>Supabase Auth</span></div></div><form action={signOutAction}><button className="admin-logout" type="submit" title="Log keluar"><LogOut size={18} /></button></form></div>
        </header>
        {storageError && <div className="admin-storage-error" role="alert"><AlertTriangle size={16} />{storageError}</div>}
        <div className="admin-content">
          {module === 'overview' && <NewsroomOverview onNavigate={navigate} />}
          {module === 'review' && <EditorialReview onNavigate={navigate} />}
          {module === 'publications' && <PublicationManager />}
          {module === 'media' && <MediaLibrary />}
          {module === 'site-content' && <SiteContentManager />}
        </div>
      </div>
    </div>
  );
}
