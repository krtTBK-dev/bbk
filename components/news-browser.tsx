'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowDownWideNarrow, FileSearch, Search, SlidersHorizontal } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { NewsListItem } from './news-card';

export function NewsBrowser({ mode = 'archive' }: { mode?: 'archive' | 'search' | 'special' }) {
  const searchParams = useSearchParams();
  const { publishedArticles, categories } = useNewsroom();
  const activeCategories = categories.filter((item) => item.active !== false);
  const initialQuery = searchParams.get('q') ?? '';
  const editorOnly = searchParams.get('pilihan') === 'editor';
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState('all');
  const [year, setYear] = useState('all');
  const [month, setMonth] = useState('all');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [pagination, setPagination] = useState({ key: '', visible: 8 });
  const filterKey = JSON.stringify([query, category, year, month, sort]);
  const visible = pagination.key === filterKey ? pagination.visible : 8;

  const years = useMemo(() => Array.from(new Set(publishedArticles.map((article) => new Date(article.publishedAt!).getFullYear()))).sort((a, b) => b - a), [publishedArticles]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return publishedArticles.filter((article) => {
      const date = new Date(article.publishedAt!);
      if (mode === 'special' && !article.specialReport) return false;
      if (editorOnly && !article.editorPick) return false;
      if (category !== 'all' && article.category !== category) return false;
      if (year !== 'all' && date.getFullYear() !== Number(year)) return false;
      if (month !== 'all' && date.getMonth() !== Number(month)) return false;
      if (normalized && !`${article.title} ${article.summary} ${article.body} ${article.reporterName}`.toLowerCase().includes(normalized)) return false;
      return true;
    }).sort((a, b) => (new Date(b.publishedAt!).getTime() - new Date(a.publishedAt!).getTime()) * (sort === 'newest' ? 1 : -1));
  }, [publishedArticles, query, category, year, month, sort, mode, editorOnly]);

  const title = mode === 'special' ? 'Laporan Khas' : mode === 'search' ? 'Carian Berita' : editorOnly ? 'Berita Pilihan Editor' : 'Arkib Berita';
  const description = mode === 'special' ? 'Liputan mendalam, wawancara dan cerita masyarakat yang memerlukan lebih daripada sekadar tajuk.' : 'Telusuri laporan yang telah diterbitkan mengikut kata kunci, kategori dan tarikh.';

  return (
    <main className="news-browser-page">
      <header className={`browser-hero ${mode === 'special' ? 'special' : ''}`}>
        <div className="container"><span className="eyebrow">{mode === 'special' ? 'LIPUTAN MENDALAM' : 'ARKIB BERITA BUKIT KEPAYANG'}</span><h1>{title}</h1><p>{description}</p></div>
      </header>
      <div className="container browser-content">
        <section className="browser-controls" aria-label="Penapis berita">
          <div className="browser-search"><Search size={20} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari tajuk, kandungan atau wartawan…" aria-label="Cari arkib" />{query && <button onClick={() => setQuery('')}>Kosongkan</button>}</div>
          <div className="filter-row">
            <span className="filter-label"><SlidersHorizontal size={16} /> Tapis</span>
            <label><span className="sr-only">Kategori</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Semua kategori</option>{activeCategories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select></label>
            <label><span className="sr-only">Tahun</span><select value={year} onChange={(event) => setYear(event.target.value)}><option value="all">Semua tahun</option>{years.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label><span className="sr-only">Bulan</span><select value={month} onChange={(event) => setMonth(event.target.value)}><option value="all">Semua bulan</option>{['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'].map((item, index) => <option key={item} value={index}>{item}</option>)}</select></label>
            <label className="sort-select"><ArrowDownWideNarrow size={15} /><select value={sort} onChange={(event) => setSort(event.target.value as 'newest' | 'oldest')} aria-label="Susunan"><option value="newest">Terkini dahulu</option><option value="oldest">Terlama dahulu</option></select></label>
          </div>
        </section>
        <div className="results-summary"><span><strong>{filtered.length}</strong> laporan ditemui</span>{(query || category !== 'all' || year !== 'all' || month !== 'all') && <button onClick={() => { setQuery(''); setCategory('all'); setYear('all'); setMonth('all'); }}>Set semula penapis</button>}</div>
        {filtered.length > 0 ? <><div className="latest-news-list browser-results">{filtered.slice(0, visible).map((article) => <NewsListItem key={article.id} article={article} />)}</div>{visible < filtered.length && <button className="load-more-button" onClick={() => setPagination({ key: filterKey, visible: visible + 8 })}>Papar {Math.min(8, filtered.length - visible)} laporan seterusnya</button>}</> : <div className="empty-search-results"><FileSearch size={42} /><h2>Tiada laporan sepadan.</h2><p>Cuba kata kunci yang lebih ringkas atau kosongkan penapis tarikh dan kategori.</p><button className="button button-primary" onClick={() => { setQuery(''); setCategory('all'); setYear('all'); setMonth('all'); }}>Papar semua berita</button></div>}
      </div>
    </main>
  );
}
