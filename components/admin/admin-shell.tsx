'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AlertTriangle, BarChart3, CalendarDays, BellRing, BookOpenCheck, ChevronDown, CircleUserRound, ClipboardCheck, FileClock, Files, Image as ImageIcon, Inbox, LayoutDashboard, Lock, LayoutTemplate, Library, LogOut, Menu, Megaphone, PenLine, Plus, Settings, ShieldAlert, UserRound, UsersRound, X } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { cx } from '@/lib/utils';
import { NewsroomOverview } from './overview';
import { AssignmentDesk } from './assignments';
import { ReporterDesk } from './reporter-desk';
import { EditorialReview } from './editorial-review';
import { PublicationManager } from './publications';
import { MediaLibrary } from './media-library';
import { AnalyticsDesk } from './analytics';
import { NewsroomSettings } from './settings';
import { AnnouncementManager } from './announcements';
import { NewsroomInbox } from './inbox';
import { HomepageManager } from './homepage-manager';
import { IdentityManager } from './identity-manager';
import { CalendarManager } from './calendar-manager';
import { canAccessModule, AUTH_LIMITS } from '@/lib/auth/access';
import { signOutAction } from '@/app/auth/actions';
import { ROLE_LABEL } from '@/lib/auth/types';

export type AdminModule = 'overview' | 'assignments' | 'my-desk' | 'review' | 'homepage' | 'identity' | 'kalendar' | 'publications' | 'media' | 'analytics' | 'announcements' | 'inbox' | 'users' | 'settings';

const editorNav: Array<{ id: AdminModule; label: string; icon: React.ElementType; group?: string }> = [
  { id: 'overview', label: 'Newsroom Overview', icon: LayoutDashboard, group: 'RUANG KERJA' },
  { id: 'review', label: 'Editorial Review', icon: ClipboardCheck, group: 'EDITORIAL' },
  { id: 'publications', label: 'Publication Manager', icon: Files },
  { id: 'media', label: 'Media Library', icon: Library, group: 'OPERASI' },
];

const reporterNav: Array<{ id: AdminModule; label: string; icon: React.ElementType; group?: string }> = [
  { id: 'my-desk', label: 'Meja Wartawan', icon: PenLine, group: 'LIPUTAN SAYA' },
  { id: 'media', label: 'Media Saya', icon: Library },
];

const moduleTitles: Record<AdminModule, { title: string; subtitle: string }> = {
  overview: { title: 'Newsroom Overview', subtitle: 'Nadi penerbitan dan kerja editorial hari ini.' },
  assignments: { title: 'Assignment Desk', subtitle: 'Rancang liputan, tugaskan wartawan dan pantau perkembangan.' },
  'my-desk': { title: 'Meja Wartawan', subtitle: 'Tugasan, draf dan penghantaran laporan anda.' },
  review: { title: 'Editorial Review', subtitle: 'Semak fakta, sunting laporan dan buat keputusan editorial.' },
  homepage: { title: 'Homepage Visual Manager', subtitle: 'Susun, sembunyi dan terbitkan seksyen muka hadapan — tanpa mengubah kod.' },
  kalendar: { title: 'Kalendar Komuniti', subtitle: 'Aktiviti akan datang, rekod mesyuarat dan pautan laporan BBK.' },
  identity: { title: 'Pengurus Header & Identiti Laman', subtitle: 'Logo, banner, masthead dan slogan — draf, pratonton dan terbitkan.' },
  publications: { title: 'Publication Manager', subtitle: 'Terbit, jadual, arkib dan rekod setiap perubahan status.' },
  media: { title: 'Media Library', subtitle: 'Urus aset visual, kredit dan kategori media.' },
  analytics: { title: 'Analytics', subtitle: 'Data sebenar daripada acara tempatan—tanpa angka rekaan.' },
  announcements: { title: 'Pengumuman Penting', subtitle: 'Kawal mesej yang muncul pada bar pengumuman pembaca.' },
  inbox: { title: 'Peti Mesej', subtitle: 'Rekod borang demo yang disimpan pada pelayar ini.' },
  users: { title: 'Pengurusan Pengguna', subtitle: 'Akaun wartawan, status, peranan dan jejak audit.' },
  settings: { title: 'Tetapan & Organisasi', subtitle: 'Nama wartawan, identiti penerbitan dan status sistem.' },
};

/**
 * Tajuk modul khusus untuk wartawan. Modul `media` dikongsi dua peranan,
 * jadi tajuk editor ("Media Library") tidak sesuai untuk wartawan.
 */
const reporterModuleTitles: Partial<Record<AdminModule, { title: string; subtitle: string }>> = {
  'my-desk': { title: 'Meja Wartawan', subtitle: 'Tugasan, draf dan penghantaran laporan anda.' },
  media: { title: 'Media Saya', subtitle: 'Gambar dan fail yang anda muat naik untuk laporan sendiri.' },
};

export function AdminShell() {
  const newsroom = useNewsroom();
  const { activeRole, activeReporterId, reporters, articles, messages, storageError } = newsroom;
  const [module, setModule] = useState<AdminModule>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [focusArticleId, setFocusArticleId] = useState<string>();

  const role: 'ketua-editor' | 'wartawan' = 'ketua-editor';
  const currentName = 'Ketua Editor';
  const pendingCount = articles.filter((article) => article.status === 'pending_review').length;
  const unreadCount = messages.filter((message) => !message.read).length;

  /**
   * NAVIGASI MENGIKUT PERANAN
   * -------------------------
   * Menu wartawan disusun daripada `ROLE_MODULES.wartawan` — menu terlarang
   * TIDAK dipaparkan langsung (bukan sekadar dilumpuhkan).
   */
  const nav = (role === 'ketua-editor' ? editorNav : reporterNav)
    .filter((item) => canAccessModule(role, item.id));

  /** Semakan kedua: modul editor dipaksa keluar jika peranan bukan Ketua Editor. */
  useEffect(() => {
    if (!canAccessModule(role, module)) setModule(role === 'ketua-editor' ? 'overview' : 'my-desk');
  }, [role, module]);

  function navigasiSelamat(next: AdminModule) {
    if (!canAccessModule(role, next)) {
      setModule(role === 'ketua-editor' ? 'overview' : 'my-desk');
      setSidebarOpen(false);
      return;
    }
    setModule(next);
    setSidebarOpen(false);
    if (next !== 'review') setFocusArticleId(undefined);
  }

  function openReview(articleId: string) {
    setFocusArticleId(articleId);
    setModule('review');
  }

  function navigate(next: AdminModule) {
    setModule(next);
    setSidebarOpen(false);
    if (next !== 'review') setFocusArticleId(undefined);
  }

  return (
    <div className="admin-shell">
      <aside className={cx('admin-sidebar', sidebarOpen && 'open')}>
        <div className="admin-sidebar-brand"><Link href="/" className="admin-wordmark"><span>BERITA</span><strong>BUKIT KEPAYANG</strong></Link><span className="admin-environment">EDITOR</span><button className="admin-mobile-close" onClick={() => setSidebarOpen(false)}><X /></button></div>
        <nav className="admin-nav">{nav.map((item) => <div key={item.id}>{item.group && <span className="admin-nav-group">{item.group}</span>}<button className={cx(module === item.id && 'active')} onClick={() => navigasiSelamat(item.id)}><item.icon size={18} /><span>{item.label}</span>{item.id === 'review' && pendingCount > 0 && <b>{pendingCount}</b>}{item.id === 'inbox' && unreadCount > 0 && <b>{unreadCount}</b>}</button></div>)}</nav>
        <div className="admin-sidebar-bottom">
          <button className="workflow-help-button" onClick={() => setWorkflowOpen(!workflowOpen)}><FileClock size={18} /><span>Aliran kerja editorial</span><ChevronDown size={15} /></button>
          {workflowOpen && <div className="workflow-help"><p>Tugasan baharu → Dalam liputan → Laporan dihantar → Semakan editor → Pembetulan → Diluluskan → Diterbitkan → Diarkibkan</p><small>Wartawan tidak boleh menerbitkan secara langsung.</small></div>}
          <div className="admin-session-note">
            <span>Log masuk sebagai</span>
            <strong>{currentName}</strong>
            <em>{ROLE_LABEL[role]} · Supabase Auth</em>
          </div>
          <Link href="/" className="view-portal-link">← Lihat portal pembaca</Link>
        </div>
      </aside>
      {sidebarOpen && <button className="admin-sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Tutup navigasi" />}
      <div className="admin-workspace">
        <header className="admin-topbar">
          <button className="admin-menu-button" onClick={() => setSidebarOpen(true)}><Menu size={21} /></button>
          <div className="admin-topbar-title"><h1>{moduleTitles[module].title}</h1><p>{moduleTitles[module].subtitle}</p></div>
          <div className="admin-topbar-actions">
            <div className="admin-notification"><BellRing size={19} />{(pendingCount + unreadCount) > 0 && <span>{pendingCount + unreadCount}</span>}</div>
            {/* Identiti sesi: peranan DIPAPARKAN, tidak boleh ditukar di sini. */}
            <div className="admin-role-identity">
              <CircleUserRound size={23} />
              <div><strong>{currentName}</strong><span>{ROLE_LABEL[role]} · Supabase Auth</span></div>
            </div>
            <form action={signOutAction}><button className="admin-logout" type="submit" title="Log keluar"><LogOut size={18} /></button></form>
          </div>
        </header>
        <div className="admin-auth-warning"><AlertTriangle size={16} /><span>Sesi Ketua Editor disahkan oleh Supabase Auth dan peranan PostgreSQL. Sesetengah modul newsroom lama masih dalam migrasi; jangan anggap ia telah disegerakkan ke backend.</span></div>
        {storageError && <div className="admin-storage-error"><AlertTriangle size={16} />{storageError}</div>}
        <div className="admin-content">
          {module === 'overview' && activeRole === 'editor' && <NewsroomOverview onNavigate={navigate} />}
          {module === 'assignments' && activeRole === 'editor' && <AssignmentDesk onOpenArticle={openReview} />}
          {module === 'my-desk' && activeRole === 'reporter' && <ReporterDesk />}
          {module === 'review' && activeRole === 'editor' && <EditorialReview focusArticleId={focusArticleId} onNavigate={navigate} />}
          {module === 'homepage' && activeRole === 'editor' && <HomepageManager />}
          {module === 'identity' && activeRole === 'editor' && <IdentityManager />}
          {module === 'kalendar' && activeRole === 'editor' && <CalendarManager />}
          {module === 'publications' && activeRole === 'editor' && <PublicationManager />}
          {module === 'media' && <MediaLibrary />}
          {module === 'analytics' && activeRole === 'editor' && <AnalyticsDesk />}
          {module === 'announcements' && activeRole === 'editor' && <AnnouncementManager />}
          {module === 'inbox' && activeRole === 'editor' && <NewsroomInbox />}
          {module === 'settings' && role === 'ketua-editor' && <NewsroomSettings />}
        </div>
      </div>
    </div>
  );
}
