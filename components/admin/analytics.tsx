'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, BarChart3, Download, ExternalLink, Eye, FileBarChart, Link2, MousePointerClick, Share2, UsersRound } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { formatDate, getCategoryName } from '@/lib/utils';

export function AnalyticsDesk() {
  const { analytics, articles, publishedArticles } = useNewsroom();
  const [range, setRange] = useState<'7' | '30' | 'all'>('30');
  const filtered = useMemo(() => {
    if (range === 'all') return analytics;
    const cutoff = Date.now() - Number(range) * 24 * 60 * 60 * 1000;
    return analytics.filter((event) => new Date(event.createdAt).getTime() >= cutoff);
  }, [analytics, range]);
  const views = filtered.filter((event) => event.type === 'view');
  const shares = filtered.filter((event) => event.type === 'share');
  const clicks = filtered.filter((event) => event.type === 'outbound_click');
  const uniqueReaders = new Set(views.map((event) => event.readerId)).size;
  const articleStats = articles.map((article) => ({
    article,
    views: views.filter((event) => event.articleId === article.id).length,
    readers: new Set(views.filter((event) => event.articleId === article.id).map((event) => event.readerId)).size,
    shares: shares.filter((event) => event.articleId === article.id).length,
  })).filter((item) => item.views > 0 || item.shares > 0).sort((a, b) => b.views - a.views).slice(0, 10);
  const sources = Object.entries(views.reduce<Record<string, number>>((result, event) => { result[event.source] = (result[event.source] ?? 0) + 1; return result; }, {})).sort((a, b) => b[1] - a[1]);
  const sharePlatforms = Object.entries(shares.reduce<Record<string, number>>((result, event) => { const key = event.platform ?? 'lain'; result[key] = (result[key] ?? 0) + 1; return result; }, {})).sort((a, b) => b[1] - a[1]);
  const categoryStats = Object.entries(views.reduce<Record<string, number>>((result, event) => { const article = articles.find((item) => item.id === event.articleId); if (article) result[article.category] = (result[article.category] ?? 0) + 1; return result; }, {})).sort((a, b) => b[1] - a[1]);
  const maxCategory = Math.max(...categoryStats.map((item) => item[1]), 1);

  function exportCsv() {
    const rows = [['id', 'jenis', 'artikel_id', 'pembaca_id', 'sumber', 'platform', 'masa'], ...filtered.map((event) => [event.id, event.type, event.articleId ?? '', event.readerId, event.source, event.platform ?? '', event.createdAt])];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `bbk-analitik-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
  }

  return (
    <div className="analytics-page">
      <div className="analytics-toolbar"><div className="analytics-range">{(['7', '30', 'all'] as const).map((item) => <button key={item} className={range === item ? 'active' : ''} onClick={() => setRange(item)}>{item === 'all' ? 'Semua data' : `${item} hari`}</button>)}</div><button className="button admin-secondary-button" onClick={exportCsv} disabled={!filtered.length}><Download size={16} /> Eksport CSV</button></div>
      <div className="analytics-honesty-banner"><BarChart3 size={20} /><div><strong>Analitik tempatan, bukan analitik pelayan</strong><p>Data direkodkan hanya apabila artikel dibaca atau butang perkongsian/pautan digunakan pada pelayar ini. Ia bukan ukuran pembaca keseluruhan portal.</p></div></div>
      <div className="analytics-stat-grid"><div><span className="analytics-icon green"><UsersRound /></span><div><span>Pembaca unik</span><strong>{uniqueReaders}</strong><small>ID pelayar berbeza · julat dipilih</small></div></div><div><span className="analytics-icon blue"><Eye /></span><div><span>Paparan artikel</span><strong>{views.length}</strong><small>Acara view yang direkodkan</small></div></div><div><span className="analytics-icon gold"><Share2 /></span><div><span>Perkongsian</span><strong>{shares.length}</strong><small>Klik butang kongsi / salin</small></div></div><div><span className="analytics-icon purple"><MousePointerClick /></span><div><span>Klik pautan luar</span><strong>{clicks.length}</strong><small>Sumber imej dan video</small></div></div></div>
      {!filtered.length && <div className="analytics-zero-state"><FileBarChart size={42} /><h3>Belum ada acara pada julat ini.</h3><p>Buka mana-mana artikel yang diterbitkan untuk mula menguji penjejakan. Tiada data latar atau angka populariti rekaan disediakan.</p><Link href="/" className="button admin-primary-button">Buka portal pembaca <ArrowRight size={16} /></Link></div>}
      <div className="analytics-main-grid">
        <section className="admin-panel analytics-popular"><div className="admin-panel-head"><div><h3>Artikel popular</h3><p>Berdasarkan acara tempatan dalam julat dipilih.</p></div></div>{articleStats.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Artikel</th><th>Paparan</th><th>Pembaca</th><th>Kongsi</th></tr></thead><tbody>{articleStats.map(({ article, views: count, readers, shares: articleShares }, index) => <tr key={article.id}><td><div className="analytics-article-cell"><span>{index + 1}</span><div><strong>{article.title}</strong><small>{getCategoryName(article.category)}</small></div></div></td><td><strong>{count}</strong></td><td>{readers}</td><td>{articleShares}</td></tr>)}</tbody></table></div> : <div className="admin-empty-state"><Eye size={35} /><p>Belum ada artikel dengan paparan direkodkan.</p></div>}</section>
        <section className="admin-panel analytics-sources"><div className="admin-panel-head"><div><h3>Sumber trafik</h3><p>Hostname perujuk atau “langsung/tempatan”.</p></div></div>{sources.length ? sources.map(([source, count]) => <div className="source-row" key={source}><span><ExternalLink size={15} />{source}</span><strong>{count}</strong><small>{views.length ? Math.round((count / views.length) * 100) : 0}% paparan</small></div>) : <div className="admin-empty-small"><Link2 size={25} /><p>Tiada sumber trafik direkodkan.</p></div>}<h4 className="share-breakdown-title">Platform perkongsian</h4>{sharePlatforms.length ? sharePlatforms.map(([platform, count]) => <div className="source-row" key={platform}><span><Share2 size={15} />{platform.replaceAll('_', ' ')}</span><strong>{count}</strong><small>klik butang</small></div>) : <p className="data-honesty-note">Belum ada klik perkongsian.</p>}</section>
      </div>
      <section className="admin-panel category-performance"><div className="admin-panel-head"><div><h3>Prestasi kategori</h3><p>Jumlah paparan artikel bagi setiap kategori.</p></div><span>{publishedArticles.length} artikel awam</span></div>{categoryStats.length ? <div className="category-performance-grid">{categoryStats.map(([category, count]) => <div key={category}><span>{getCategoryName(category)}</span><div><i style={{ width: `${(count / maxCategory) * 100}%` }} /></div><strong>{count}</strong></div>)}</div> : <div className="admin-empty-small"><BarChart3 size={25} /><p>Prestasi kategori akan muncul selepas paparan direkodkan.</p></div>}</section>
      <div className="analytics-method"><h3>Skop pengukuran</h3><div><p><strong>Direkodkan:</strong> paparan artikel, ID pembaca rawak pelayar, perujuk asas, klik WhatsApp/Facebook/salin pautan, klik sumber imej dan video.</p><p><strong>Tidak direkodkan:</strong> pembaca pada peranti lain, masa bacaan sebenar, lokasi tepat, demografi, konversi iklan atau kejayaan perkongsian selepas aplikasi luar dibuka.</p></div><span>Acara disimpan maksimum 5,000 rekod terkini dalam localStorage.</span></div>
    </div>
  );
}
