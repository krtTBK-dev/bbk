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
import { UserManager } from './user-manager';
import { canAccessModule, AUTH_LIMITS } from '@/lib/auth/access';
import { clearSession, readSession, readUserStore, tambahAudit, writeUserStore } from '@/lib/auth/store';
import { ROLE_LABEL, type PreviewSession } from '@/lib/auth/types';

export type AdminModule = 'overview' | 'assignments' | 'my-desk' | 'review' | 'homepage' | 'identity' | 'kalendar' | 'publications' | 'media' | 'analytics' | 'announcements' | 'inbox' | 'users' | 'settings';

const editorNav: Array<{ id: AdminModule; label: string; icon: React.ElementType; group?: string }> = [
  { id: 'overview', label: 'Newsroom Overview', icon: LayoutDashboard, group: 'RUANG KERJA' },
  { id: 'assignments', label: 'Assignment Desk', icon: PenLine },
  { id: 'review', label: 'Editorial Review', icon: ClipboardCheck, group: 'EDITORIAL' },
  { id: 'homepage', label: 'Homepage Visual Manager', icon: LayoutTemplate },
  { id: 'identity', label: 'Header & Identiti Laman', icon: ImageIcon },
  { id: 'kalendar', label: 'Kalendar Komuniti', icon: CalendarDays },
  { id: 'publications', label: 'Publication Manager', icon: Files },
  { id: 'media', label: 'Media Library', icon: Library, group: 'OPERASI' },
  { id: 'announcements', label: 'Pengumuman', icon: Megaphone },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'inbox', label: 'Peti Mesej', icon: Inbox },
  { id: 'users', label: 'Pengurusan Pengguna', icon: UsersRound, group: 'PENTADBIRAN' },
  { id: 'settings', label: 'Tetapan & Organisasi', icon: Settings },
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
  const [session, setSession] = useState<PreviewSession | null>(null);
  const [sessionSedia, setSessionSedia] = useState(false);
  const [module, setModule] = useState<AdminModule>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [focusArticleId, setFocusArticleId] = useState<string>();

  /**
   * SESI LOG MASUK (Pusingan 52)
   * ---------------------------
   * Peranan dibaca daripada REKOD AKAUN melalui `/login` — bukan daripada
   * pemilih peranan. Tiada sesi bermakna tiada akses ke newsroom.
   *
   * PERINGATAN: ini semakan di pelayar sahaja. Menulis `bbk-auth-preview` di
   * DevTools boleh memintasnya. Lihat AUTH_LIMITS.
   */
  useEffect(() => {
    const s = readSession();
    setSession(s);
    setSessionSedia(true);
    if (!s) return;
    /* Segerakkan peranan newsroom dengan akaun yang log masuk. */
    if (s.role === 'ketua-editor') {
      newsroom.setActiveRole('editor');
      setModule('overview');
    } else {
      const akaun = readUserStore().reporters.find((u) => u.id === s.userId);
      newsroom.setActiveRole('reporter');
      if (akaun?.newsroomReporterId) newsroom.setActiveReporterId(akaun.newsroomReporterId);
      setModule('my-desk');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const role: 'ketua-editor' | 'wartawan' = session?.role ?? 'wartawan';
  const akaunSesi = session ? (session.role === 'ketua-editor'
    ? readUserStore().chief
    : readUserStore().reporters.find((u) => u.id === session.userId)) : undefined;

  const currentReporter = reporters.find((reporter) => reporter.id === activeReporterId);
  /* Nama dipaparkan daripada REKOD AKAUN sesi (bukan tetapan lama editorName). */
  const currentName = akaunSesi?.fullName ?? (session?.role === 'ketua-editor'
    ? 'Ketua Editor'
    : currentReporter?.name ?? 'Wartawan');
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

  function logKeluar() {
    const s = readSession();
    if (s) {
      const store = readUserStore();
      tambahAudit(store, 'log-keluar-pratonton', { id: s.userId, name: s.name },
        { id: s.userId, name: s.name }, 'Log keluar dari newsroom (pratonton)');
      writeUserStore(store);
    }
    clearSession();
    window.location.href = '/login';
  }

  /* ---------------------- Tiada sesi → /login ---------------------- */
  if (!sessionSedia) {
    return <div className="admin-session-gate"><span>Menyemak sesi…</span></div>;
  }

  if (!session) {
    return (
      <main className="admin-access-page">
        <section className="access-brand-panel">
          <Link href="/" className="admin-wordmark"><span>BERITA</span><strong>BUKIT KEPAYANG</strong><small>MEDIA RASMI KRT TAMAN BUKIT KEPAYANG</small></Link>
          <div className="access-brand-copy"><span className="eyebrow">SISTEM PENGURUSAN BILIK BERITA</span><h1>Dari tugasan<br />kepada berita.</h1><p>Satu ruang kerja untuk merancang liputan, menyemak laporan dan menjaga standard penerbitan komuniti.</p></div>
          <div className="access-workflow"><span>TUGASAN</span><i /><span>LIPUTAN</span><i /><span>SEMAKAN</span><i /><span>TERBIT</span></div>
          <Link href="/" className="access-back-link">← Kembali ke portal pembaca</Link>
        </section>
        <section className="access-form-panel">
          <div className="access-form-wrap">
            <div className="demo-system-badge"><Lock size={17} /><span>AKSES TERKAWAL · PRATONTON UI</span></div>
            <h2>Log masuk diperlukan</h2>
            <p>Ruang kerja ini memerlukan akaun newsroom. Peranan anda (Ketua Editor atau Wartawan) ditentukan oleh rekod akaun, bukan dipilih di sini.</p>
            <Link href="/login" className="access-login-button">Log masuk ke newsroom →</Link>
            <div className="access-security-note"><AlertTriangle size={18} /><p>{AUTH_LIMITS.ringkas} Semua perubahan disimpan dalam localStorage pelayar ini.</p></div>
            <Link href="/" className="access-back-link inline">← Kembali ke portal pembaca</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="admin-shell">
      <aside className={cx('admin-sidebar', sidebarOpen && 'open')}>
        <div className="admin-sidebar-brand"><Link href="/" className="admin-wordmark"><span>BERITA</span><strong>BUKIT KEPAYANG</strong></Link><span className="admin-environment">PRATONTON</span><button className="admin-mobile-close" onClick={() => setSidebarOpen(false)}><X /></button></div>
        <nav className="admin-nav">{nav.map((item) => <div key={item.id}>{item.group && <span className="admin-nav-group">{item.group}</span>}<button className={cx(module === item.id && 'active')} onClick={() => navigasiSelamat(item.id)}><item.icon size={18} /><span>{item.label}</span>{item.id === 'review' && pendingCount > 0 && <b>{pendingCount}</b>}{item.id === 'inbox' && unreadCount > 0 && <b>{unreadCount}</b>}</button></div>)}</nav>
        <div className="admin-sidebar-bottom">
          <button className="workflow-help-button" onClick={() => setWorkflowOpen(!workflowOpen)}><FileClock size={18} /><span>Aliran kerja editorial</span><ChevronDown size={15} /></button>
          {workflowOpen && <div className="workflow-help"><p>Tugasan baharu → Dalam liputan → Laporan dihantar → Semakan editor → Pembetulan → Diluluskan → Diterbitkan → Diarkibkan</p><small>Wartawan tidak boleh menerbitkan secara langsung.</small></div>}
          <div className="admin-session-note">
            <span>Log masuk sebagai</span>
            <strong>{currentName}</strong>
            <em>{ROLE_LABEL[role]} · Sesi pratonton</em>
          </div>
          <Link href="/" className="view-portal-link">← Lihat portal pembaca</Link>
        </div>
      </aside>
      {sidebarOpen && <button className="admin-sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Tutup navigasi" />}
      <div className="admin-workspace">
        <header className="admin-topbar">
          <button className="admin-menu-button" onClick={() => setSidebarOpen(true)}><Menu size={21} /></button>
          <div className="admin-topbar-title"><h1>{(role === 'wartawan' ? reporterModuleTitles[module] : undefined)?.title ?? moduleTitles[module].title}</h1><p>{(role === 'wartawan' ? reporterModuleTitles[module] : undefined)?.subtitle ?? moduleTitles[module].subtitle}</p></div>
          <div className="admin-topbar-actions">
            {role === 'ketua-editor' && <button className="admin-quick-create" onClick={() => navigate('assignments')}><Plus size={17} /><span>Tugasan baharu</span></button>}
            <div className="admin-notification"><BellRing size={19} />{(pendingCount + unreadCount) > 0 && <span>{pendingCount + unreadCount}</span>}</div>
            {/* Identiti sesi: peranan DIPAPARKAN, tidak boleh ditukar di sini. */}
            <div className="admin-role-identity">
              <CircleUserRound size={23} />
              <div><strong>{currentName}</strong><span>{ROLE_LABEL[role]} · Pratonton</span></div>
            </div>
            <button className="admin-logout" onClick={logKeluar} title="Log keluar"><LogOut size={18} /></button>
          </div>
        </header>
        <div className="admin-auth-warning"><AlertTriangle size={16} /><span><strong>Pratonton UI:</strong> tiada Supabase Auth, database atau RLS aktif. Peranan mengawal paparan menu sahaja — bukan keselamatan pelayan. Data disimpan dalam pelayar ini.</span></div>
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
          {module === 'users' && role === 'ketua-editor' && <UserManager />}
          {module === 'settings' && role === 'ketua-editor' && <NewsroomSettings />}
        </div>
      </div>
    </div>
  );
}
