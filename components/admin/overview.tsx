'use client';

import { ArrowRight, CheckCircle2, Files, FileWarning } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { articleStatusLabels, formatDate } from '@/lib/utils';
import type { AdminModule } from './admin-shell';

export function NewsroomOverview({ onNavigate }: { onNavigate: (module: AdminModule) => void }) {
  const { articles, publishedArticles, hydrated, storageError } = useNewsroom();
  const pending = articles.filter((article) => article.status === 'pending_review');
  const drafts = articles.filter((article) => ['draft', 'revision'].includes(article.status));
  const ordered = [...articles].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 6);

  return (
    <div className="overview-page">
      <div className="admin-welcome">
        <div><span className="admin-date">{formatDate(new Date().toISOString())}</span><h2>Newsroom Ketua Editor</h2><p>Ringkasan rekod editorial yang dimuatkan daripada perkhidmatan backend.</p></div>
      </div>
      {storageError && <div className="admin-storage-error" role="alert">{storageError}</div>}
      <div className="admin-stat-grid">
        <button className="admin-stat-card green" onClick={() => onNavigate('publications')}><div><span>Diterbitkan</span><strong>{publishedArticles.length}</strong><small>Rekod daripada endpoint editorial</small></div><Files size={22} /></button>
        <button className="admin-stat-card slate" onClick={() => onNavigate('publications')}><div><span>Draf / pembetulan</span><strong>{drafts.length}</strong><small>Rekod belum diterbitkan</small></div><Files size={22} /></button>
        <button className="admin-stat-card gold" onClick={() => onNavigate('review')}><div><span>Menunggu semakan</span><strong>{pending.length}</strong><small>Barisan semakan editorial</small></div><FileWarning size={22} /></button>
      </div>
      <div className="overview-secondary-grid">
        <section className="admin-panel review-queue-panel">
          <div className="admin-panel-head"><div><h3>Semakan editorial</h3><p>Artikel menunggu keputusan Ketua Editor.</p></div><span className="count-badge">{pending.length}</span></div>
          {pending.map((article) => <button className="review-queue-item" key={article.id} onClick={() => onNavigate('review')}><span className="queue-icon"><FileWarning size={18} /></span><div><strong>{article.title}</strong><span>{article.reporterName} · {articleStatusLabels[article.status]}</span></div><ArrowRight size={16} /></button>)}
          {!pending.length && <div className="admin-empty-small"><CheckCircle2 size={25} /><p>{hydrated ? 'Tiada artikel menunggu semakan.' : 'Memuatkan rekod editorial…'}</p></div>}
          <button className="admin-panel-footer-button" onClick={() => onNavigate('review')}>Buka semakan <ArrowRight size={14} /></button>
        </section>
        <section className="admin-panel workflow-panel">
          <div className="admin-panel-head"><div><h3>Rekod dikemas kini</h3><p>Perubahan paling terkini daripada pangkalan data editorial.</p></div></div>
          {ordered.map((article) => <div className="mini-message" key={article.id}><strong>{article.title}</strong><span>{articleStatusLabels[article.status]} · {formatDate(article.updatedAt, true)}</span></div>)}
          {!ordered.length && <div className="admin-empty-small"><Files size={25} /><p>{hydrated ? 'Belum ada artikel dalam pangkalan data.' : 'Memuatkan rekod editorial…'}</p></div>}
          <button className="admin-panel-footer-button" onClick={() => onNavigate('publications')}>Buka penerbitan <ArrowRight size={14} /></button>
        </section>
      </div>
    </div>
  );
}
