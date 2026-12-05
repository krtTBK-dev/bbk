'use client';

import Link from 'next/link';
import { Activity, ArrowRight, BarChart3, CalendarClock, CheckCircle2, ClipboardList, FileEdit, Files, FileWarning, Plus, Send, UserRound } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { articleStatusLabels, formatDate, formatShortDate } from '@/lib/utils';
import type { AdminModule } from './admin-shell';

export function NewsroomOverview({ onNavigate }: { onNavigate: (module: AdminModule) => void }) {
  const { articles, assignments, reviews, publishedArticles, analytics, reporters, settings, messages } = useNewsroom();
  const stats = [
    { label: 'Artikel diterbitkan', value: publishedArticles.length, note: 'Boleh dilihat pembaca', icon: Files, tone: 'green', module: 'publications' as AdminModule },
    { label: 'Draf & liputan', value: articles.filter((article) => ['draft', 'in_coverage', 'revision'].includes(article.status)).length, note: 'Belum selesai', icon: FileEdit, tone: 'slate', module: 'publications' as AdminModule },
    { label: 'Tugasan aktif', value: assignments.filter((assignment) => ['new', 'in_coverage', 'revision'].includes(assignment.status)).length, note: 'Perlu tindakan', icon: ClipboardList, tone: 'blue', module: 'assignments' as AdminModule },
    { label: 'Menunggu semakan', value: articles.filter((article) => article.status === 'pending_review').length, note: 'Dalam barisan editor', icon: FileWarning, tone: 'gold', module: 'review' as AdminModule },
    { label: 'Berita dijadualkan', value: articles.filter((article) => article.status === 'scheduled').length, note: 'Penjadual tempatan', icon: CalendarClock, tone: 'purple', module: 'publications' as AdminModule },
  ];
  const uniqueReaders = new Set(analytics.map((event) => event.readerId)).size;
  const views = analytics.filter((event) => event.type === 'view').length;
  const unread = messages.filter((message) => !message.read).length;
  const pipeline = [
    { label: 'Tugasan baharu', count: assignments.filter((item) => item.status === 'new').length },
    { label: 'Dalam liputan', count: assignments.filter((item) => item.status === 'in_coverage').length + articles.filter((item) => item.status === 'draft').length },
    { label: 'Semakan editor', count: articles.filter((item) => item.status === 'pending_review').length },
    { label: 'Pembetulan', count: articles.filter((item) => item.status === 'revision').length },
    { label: 'Diluluskan', count: articles.filter((item) => item.status === 'approved').length },
    { label: 'Dijadualkan', count: articles.filter((item) => item.status === 'scheduled').length },
    { label: 'Diterbitkan', count: publishedArticles.length },
  ];
  const maxPipeline = Math.max(...pipeline.map((item) => item.count), 1);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const next = new Date(date); next.setDate(next.getDate() + 1);
    return { date, count: analytics.filter((event) => event.type === 'view' && new Date(event.createdAt) >= date && new Date(event.createdAt) < next).length };
  });
  const maxViews = Math.max(...days.map((day) => day.count), 1);

  return (
    <div className="overview-page">
      <div className="admin-welcome"><div><span className="admin-date">{formatDate(new Date().toISOString())}</span><h2>Selamat bekerja, {settings.editorName}.</h2><p>Berikut ialah keadaan sebenar newsroom pada peranti ini.</p></div><button className="button admin-primary-button" onClick={() => onNavigate('assignments')}><Plus size={17} /> Cipta tugasan</button></div>
      <div className="admin-stat-grid">{stats.map((stat) => <button key={stat.label} className={`admin-stat-card ${stat.tone}`} onClick={() => onNavigate(stat.module)}><div><span>{stat.label}</span><strong>{stat.value}</strong><small>{stat.note}</small></div><stat.icon size={22} /></button>)}</div>
      <div className="overview-main-grid">
        <section className="admin-panel workflow-panel">
          <div className="admin-panel-head"><div><h3>Aliran penerbitan</h3><p>Kedudukan tugasan dan artikel mengikut status.</p></div><button className="admin-text-button" onClick={() => onNavigate('publications')}>Semua artikel <ArrowRight size={14} /></button></div>
          <div className="pipeline-list">{pipeline.map((item, index) => <div key={item.label}><span className="pipeline-step">{index + 1}</span><span className="pipeline-label">{item.label}</span><div className="pipeline-track"><i style={{ width: `${(item.count / maxPipeline) * 100}%` }} /></div><strong>{item.count}</strong></div>)}</div>
          <div className="workflow-integrity"><CheckCircle2 size={17} /><p>Wartawan tidak mempunyai butang penerbitan. Kelulusan dan penerbitan akhir berada di meja editor.</p></div>
        </section>
        <section className="admin-panel reader-stat-panel">
          <div className="admin-panel-head"><div><h3>Statistik pembaca</h3><p>Acara analitik tempatan sebenar.</p></div><BarChart3 size={21} /></div>
          <div className="reader-stat-summary"><div><strong>{uniqueReaders}</strong><span>Pembaca unik</span></div><div><strong>{views}</strong><span>Paparan artikel</span></div></div>
          <div className="seven-day-chart" aria-label="Paparan tujuh hari">{days.map((day) => <div key={day.date.toISOString()}><span className="chart-value">{day.count}</span><div className="chart-bar-track"><i style={{ height: `${day.count ? Math.max((day.count / maxViews) * 100, 8) : 0}%` }} /></div><small>{new Intl.DateTimeFormat('ms-MY', { weekday: 'short' }).format(day.date)}</small></div>)}</div>
          <p className="data-honesty-note">Tiada data sasaran atau angka perbandingan rekaan. Data hanya terkumpul apabila artikel dibaca pada pelayar ini.</p>
          <button className="admin-text-button" onClick={() => onNavigate('analytics')}>Buka analitik penuh <ArrowRight size={14} /></button>
        </section>
      </div>
      <div className="overview-secondary-grid">
        <section className="admin-panel review-queue-panel">
          <div className="admin-panel-head"><div><h3>Perlu perhatian editor</h3><p>Laporan yang menunggu keputusan.</p></div><span className="count-badge">{articles.filter((article) => article.status === 'pending_review').length}</span></div>
          {articles.filter((article) => article.status === 'pending_review').length ? articles.filter((article) => article.status === 'pending_review').map((article) => <button className="review-queue-item" key={article.id} onClick={() => onNavigate('review')}><span className="queue-icon"><FileWarning size={18} /></span><div><strong>{article.title}</strong><span>{article.reporterName} · {articleStatusLabels[article.status]}</span></div><ArrowRight size={16} /></button>) : <div className="admin-empty-small"><CheckCircle2 size={25} /><p>Tiada laporan menunggu semakan.</p></div>}
          <button className="admin-panel-footer-button" onClick={() => onNavigate('review')}>Buka Editorial Review <ArrowRight size={14} /></button>
        </section>
        <section className="admin-panel schedule-panel">
          <div className="admin-panel-head"><div><h3>Penjadualan berikutnya</h3><p>Diproses semasa aplikasi dibuka.</p></div><CalendarClock size={20} /></div>
          {articles.filter((article) => article.status === 'scheduled').map((article) => <div className="schedule-item" key={article.id}><span>{formatShortDate(article.scheduledAt)}</span><div><strong>{article.title}</strong><small>{article.scheduledAt ? new Intl.DateTimeFormat('ms-MY', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(article.scheduledAt)) : ''} · {article.reporterName}</small></div></div>)}
          {!articles.some((article) => article.status === 'scheduled') && <div className="admin-empty-small"><CalendarClock size={25} /><p>Tiada penerbitan dijadualkan.</p></div>}
          <p className="data-honesty-note">Ini bukan cron pelayan. Jadual hanya diproses apabila aplikasi ini dibuka.</p>
        </section>
        <section className="admin-panel inbox-summary-panel">
          <div className="admin-panel-head"><div><h3>Peti mesej demo</h3><p>Rekod borang pada peranti ini.</p></div><span className="count-badge">{unread}</span></div>
          {messages.slice(0, 3).map((message) => <div className="mini-message" key={message.id}><strong>{message.subject}</strong><span>{message.type} · {formatShortDate(message.createdAt)}</span></div>)}
          {!messages.length && <div className="admin-empty-small"><Send size={24} /><p>Belum ada mesej demo direkodkan.</p></div>}
          <button className="admin-panel-footer-button" onClick={() => onNavigate('inbox')}>Buka peti mesej <ArrowRight size={14} /></button>
        </section>
      </div>
      <div className="overview-bottom-grid">
        <section className="admin-panel activity-panel"><div className="admin-panel-head"><div><h3>Aktiviti editorial terkini</h3><p>Sejarah tindakan yang direkodkan dalam sistem tempatan.</p></div><Activity size={20} /></div><div className="activity-list">{reviews.slice(0, 6).map((review) => { const article = articles.find((item) => item.id === review.articleId); return <div key={review.id}><span className="activity-dot" /><div><strong>{review.editorName}</strong><p>{review.note}</p><span>{article?.title ?? 'Artikel tidak lagi tersedia'}</span></div><time>{formatDate(review.createdAt, true)}</time></div>; })}</div></section>
        <section className="admin-panel reporter-activity-panel"><div className="admin-panel-head"><div><h3>Aktiviti wartawan</h3><p>Beban tugasan dan laporan semasa.</p></div><UserRound size={20} /></div>{reporters.map((reporter) => { const active = assignments.filter((item) => item.reporterId === reporter.id && !['completed', 'cancelled'].includes(item.status)).length; const submitted = articles.filter((item) => item.reporterId === reporter.id && item.status === 'pending_review').length; return <div className="reporter-workload" key={reporter.id}><span className="reporter-mini-avatar">{reporter.name.slice(0, 2)}</span><div><strong>{reporter.name}</strong><span>{active} tugasan aktif · {submitted} menunggu semakan</span></div><Link href="/admin" aria-label="Ruangan wartawan"><ArrowRight size={15} /></Link></div>; })}</section>
      </div>
    </div>
  );
}
