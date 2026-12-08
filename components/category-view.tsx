'use client';

import Link from 'next/link';
import { ArrowRight, CheckCircle2, FileText, Users } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { CompactHeadline, NewsListItem, StandardStory } from './news-card';

export function CategoryView({ slug }: { slug: string }) {
  const { publishedArticles, bureaus, categories, hydrated } = useNewsroom();
  const category = categories.find((item) => item.slug === slug);
  if (!hydrated) return <div className="page-loading"><span /><p>Menyemak kategori daripada backend…</p></div>;
  if (!category) return <main className="container empty-publication"><h1>Kategori tidak ditemui</h1><Link href="/">Kembali ke utama</Link></main>;
  const articles = publishedArticles.filter((article) => article.category === slug);
  const lead = articles[0];
  const bureau = bureaus.find((item) => item.id === category.bureauId);
  const otherCategories = categories.filter((item) => item.slug !== slug && item.active !== false);

  return (
    <main className="category-page">
      <header className="category-hero">
        <div className="container">
          <div className="article-breadcrumb"><Link href="/">Utama</Link><span>/</span><span>{category.name}</span></div>
          <span className="eyebrow">BAHAGIAN BERITA</span>
          <h1>{category.name}</h1>
          <p>{category.description}</p>
          <span className="category-count">{articles.length} laporan diterbitkan pada peranti ini</span>
        </div>
      </header>
      <div className="container category-content">
        <div className="category-main">
          {lead ? (
            <>
              <section className="category-lead"><StandardStory article={lead} feature /><div className="category-secondary">{articles.slice(1, 3).map((article) => <CompactHeadline key={article.id} article={article} />)}</div></section>
              <div className="section-heading"><div><span className="eyebrow">ARKIB BAHAGIAN</span><h2>Liputan Terkini</h2></div></div>
              <div className="latest-news-list">{articles.slice(1).map((article) => <NewsListItem key={article.id} article={article} />)}</div>
            </>
          ) : (
            <div className="empty-category"><FileText size={38} /><h2>Belum ada laporan diterbitkan.</h2><p>Bahagian ini akan diisi selepas laporan pertama melalui semakan dan kelulusan editor.</p><Link href="/hubungi-editor" className="button button-primary">Cadangkan liputan <ArrowRight size={16} /></Link></div>
          )}
        </div>
        <aside className="category-sidebar">
          {bureau && <section className="bureau-box"><Users size={23} /><span className="eyebrow">BIRO SUMBER LIPUTAN</span><h3>{bureau.name}</h3><p>Biro membantu menghubungkan wartawan dengan aktiviti dan sumber komuniti. Kelulusan penerbitan kekal di bawah editor.</p>{bureau.verified ? <div className="verified-members"><span><CheckCircle2 size={14} /> Maklumat disahkan admin</span><strong>Penyelaras / ahli biro</strong><p>{bureau.members.join(' · ')}</p></div> : <span className="unverified-label">Nama keahlian tidak dipaparkan sehingga disahkan admin</span>}<div className="bureau-coverage"><strong>Bidang liputan</strong><ul>{bureau.coverage.map((item) => <li key={item}>{item}</li>)}</ul></div></section>}
          <section className="other-categories"><h3>Bahagian Lain</h3>{otherCategories.map((item) => <Link key={item.id} href={`/kategori/${item.slug}`}><span>{item.name}</span><ArrowRight size={14} /></Link>)}</section>
        </aside>
      </div>
    </main>
  );
}
