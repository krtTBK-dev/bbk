'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CalendarDays, Camera, ChevronLeft, ChevronRight, Mail, Menu, Search, X } from 'lucide-react';
import { CategoryTicker, type TickerItem } from '@/components/category-ticker';
import { categories } from '@/lib/data';
import { cx, formatDate, todayLongDate, truncate } from '@/lib/utils';

/**
 * Tarikh hari ini dikira dengan zon masa MALAYSIA secara eksplisit.
 * Tanpa zon eksplisit, pelayan (UTC) dan pelayar (zon pengguna) boleh
 * menghasilkan tarikh berbeza pada jam 00:00–08:00 waktu Malaysia — punca
 * ralat hydration. Nilai ini tidak deterministik, jadi elemen pembungkusnya
 * ditanda `suppressHydrationWarning` (React hanya mengabaikan teks elemen itu).
 */
import { useNewsroom } from '@/context/newsroom';
import { identityStyle, useSiteIdentity } from '@/lib/use-site-identity';

// Item bar navigasi: semua kategori sedia ada + Laporan Khas dan Arkib.
/** URL Facebook rasmi KRT Taman Bukit Kepayang (ditetapkan oleh editor). */
export const OFFICIAL_FACEBOOK = 'https://www.facebook.com/krttbk';

/** E-mel rasmi KRT Taman Bukit Kepayang. */
export const OFFICIAL_EMAIL = 'krtbukitkepayang@gmail.com';

const navItems: TickerItem[] = [
  ...categories.map((category) => ({ href: `/kategori/${category.slug}`, label: category.name })),
  { href: '/laporan-khas', label: 'Laporan Khas' },
  { href: '/arkib', label: 'Arkib' },
];

export function SiteHeader() {
  const pathname = usePathname();
  /**
   * Jalur akhbar utama sahaja. Jalur ini juga digunakan untuk mengehadkan
   * jalur pengumuman supaya ia tidak muncul pada halaman artikel, kategori,
   * direktori atau halaman statik lain.
   */
  const isHomePage = pathname === '/' || pathname === '';
  const router = useRouter();
  const { announcements, publishedArticles, settings } = useNewsroom();
  /* Identiti header (logo, banner, masthead, slogan) — baca TERBITAN sahaja. */
  const identity = useSiteIdentity();
  const idCfg = identity.config;
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [announcementIndex, setAnnouncementIndex] = useState(0);
  /**
   * PENTING — elak ralat hidrasi.
   * `announcements` datang daripada konteks newsroom yang membaca localStorage
   * di dalam useEffect. Semasa render pertama (pelayan), senarai masih kosong;
   * selepas hidrasi, senarai berisi. Jika HTML pelayan mengandungi <span> tetapi
   * klien menjana <Link> (kerana item ada articleSlug), React membuang seluruh
   * pokok DOM dan menjana semula — pada ketika itu teks separa lama boleh
   * terpapar sekejap sebelum diganti.
   *
   * Penyelesaian: jangan render bar pengumuman sehingga hidrasi selesai.
   * Bar muncul ~1 bingkai kemudian, tanpa ketidakpadanan HTML.
   */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const activeAnnouncements = hydrated ? announcements.filter((item) => item.active) : [];
  // `settings` juga datang daripada localStorage — nilainya berbeza antara
  // HTML pelayan (kosong) dan klien (ada pautan), jadi ia mesti dikawal sama.
  const safeSettings = hydrated ? settings : null;
  const currentAnnouncement = activeAnnouncements[announcementIndex % Math.max(activeAnnouncements.length, 1)];
  const results = query.trim().length > 1 ? publishedArticles.filter((article) => `${article.title} ${article.summary}`.toLowerCase().includes(query.toLowerCase())).slice(0, 5) : [];

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = menuOpen || searchOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen, searchOpen]);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    router.push(`/carian?q=${encodeURIComponent(query.trim())}`);
    setSearchOpen(false);
  }

  return (
    <>
      {safeSettings?.demoNotice && (
        <div className="demo-notice" role="note">
          <div className="container demo-notice-inner">
            <span className="demo-label">PRATONTON</span>
            <p>Kandungan berita awal ialah demonstrasi reka bentuk dan aliran editorial—bukan laporan kejadian yang telah disahkan.</p>
            <Link href="/tentang-kami">Status projek</Link>
          </div>
        </div>
      )}
      <div className="utility-bar">
        <div className="container utility-inner">
          {/* Nilai bergantung pada jam sebenar — React dibenarkan memaafkan perbezaan teks di sini sahaja. */}
          <span suppressHydrationWarning>{todayLongDate()}</span>
          <span className="utility-edition">Edisi Komuniti · Seremban</span>
          <div className="utility-links">
            {/*
              Arahan editor (Pusingan 38): kawalan Cari / Facebook / E-mel
              dipindahkan dari masthead ke bar atas, di sebelah kiri
              "Tentang Kami". Tujuannya supaya banner/artwork masthead tidak
              tertutup. Kedudukan pautan teks sedia ada tidak diubah.
            */}
            <button className="utility-icon-btn" onClick={() => setSearchOpen(true)} aria-label="Cari berita" title="Cari berita">
              <Search size={15} />
            </button>
            <a
              className="utility-icon-btn social-fb"
              href={safeSettings?.facebookUrl || OFFICIAL_FACEBOOK}
              target="_blank"
              rel="noreferrer"
              aria-label="Facebook rasmi KRT Taman Bukit Kepayang"
              title="Facebook rasmi KRT Taman Bukit Kepayang"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                <path fill="currentColor" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.09 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.96h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.09 24 18.1 24 12.07Z" />
              </svg>
            </a>
            <a
              className="utility-icon-btn social-mail"
              href={`mailto:${safeSettings?.contactEmail || OFFICIAL_EMAIL}`}
              aria-label="E-mel rasmi KRT Taman Bukit Kepayang"
              title="E-mel rasmi: krtbukitkepayang@gmail.com"
            >
              <Mail size={15} />
            </a>
            <span className="utility-divider" aria-hidden="true" />
            {/* Arahan editor: "Tentang Kami" di sebelah kiri "Hubungi editor". */}
            <Link href="/tentang-kami" className="about-link">Tentang Kami</Link>
            <Link href="/hubungi-editor">Hubungi editor</Link>
            <Link href="/admin" className="newsroom-link">Newsroom</Link>
          </div>
        </div>
      </div>
      {/*
        MASTHEAD — penambahbaikan visual sahaja (Konsep 6).
        ------------------------------------------------------------------
        STRUKTUR DIKEKALKAN: logo di kiri, masthead di tengah, kawalan di
        kanan. Top bar (utility-bar) di atas dan navigasi bergerak (main-nav)
        di bawah TIDAK disentuh langsung.

        Fail ini hanya menukar susunan DALAM masthead:
          1. Logo rasmi BBK dipaparkan sebagai imej (bukan teks).
          2. "BERITA BUKIT KEPAYANG" ialah SATU elemen dengan satu saiz,
             satu ketebalan dan satu warna — bukan dua span berbeza saiz.
          3. Slogan italic dengan garisan emas nipis di kiri dan kanan.
          4. Ilustrasi bukit berhutan sebagai latar kanan, dengan sapuan
             hijau dan emas. Tiada antena atau menara.
      */}
      <header className="masthead" style={identityStyle(idCfg)}>
        {idCfg.banner.visible && (
          <div
            className="masthead-art"
            aria-hidden="true"
            style={{
              backgroundImage: `url('${idCfg.banner.src}')`,
              backgroundPosition: `${idCfg.banner.focusX}% ${idCfg.banner.focusY}%`,
              opacity: idCfg.banner.opacity / 100,
            }}
          />
        )}
        <div className="container masthead-inner">
          <div className="masthead-side masthead-side-left">
            <button className="icon-button mobile-menu-button" onClick={() => setMenuOpen(true)} aria-label="Buka menu"><Menu size={22} /></button>
          </div>
          <Link href="/" className="masthead-brand" aria-label="Berita Bukit Kepayang - Laman utama">
            {idCfg.logo.visible && (
              <img
                className="masthead-logo"
                src={idCfg.logo.src}
                alt="BBK — Media Rasmi KRT Taman Bukit Kepayang"
                width={1456}
                height={870}
                decoding="async"
              />
            )}
            {idCfg.logo.visible && <span className="masthead-divider" aria-hidden="true" />}
            <span className="wordmark" style={{ alignItems: idCfg.masthead.align === 'center' ? 'center' : 'flex-start' }}>
              <span className="wordmark-title">BERITA BUKIT KEPAYANG</span>
              {idCfg.slogan.visible && (
                <span className="wordmark-slogan">
                  <i aria-hidden="true" />
                  <em>Berita Kita. Cerita Kita. Komuniti Kita.</em>
                  <i aria-hidden="true" />
                </span>
              )}
            </span>
          </Link>
          <div className="masthead-side masthead-side-right" />
        </div>
      </header>
      <nav className="main-nav" aria-label="Kategori berita">
        <div className="container nav-inner">
          <Link href="/" className={cx('nav-home', pathname === '/' && 'active')}>Utama</Link>
          <CategoryTicker items={navItems} />
          {/*
            Pautan kekal di kanan navigasi: "Galeri" sahaja (arahan editor —
            "Tentang Kami" dibuang dari sini; pautannya masih ada di top bar).
            Berada di luar jalur bergerak supaya sentiasa kelihatan dan tidak
            ikut terleret bersama animasi.
          */}
          {/*
            Pusingan 44: pautan Kalendar ditambah SEBELUM Galeri, seperti
            diminta editor ("bersebelahan dengan navigasi Galeri, di atas atau
            berdekatan"). Ticker kategori bergerak dan bar hijau atas tidak
            disentuh.
          */}
          <div className="nav-endlinks">
            <Link href="/kalendar" className="nav-endlink nav-calendar">
              <CalendarDays size={15} aria-hidden="true" /> Kalendar
            </Link>
            <Link href="/galeri" className="nav-endlink nav-gallery">
              <Camera size={15} aria-hidden="true" /> Galeri
            </Link>
          </div>
        </div>
      </nav>
      {/* Jalur pengumuman HANYA dipaparkan di muka hadapan. Halaman lain
          (artikel, kategori, arkib, direktori, statik) tidak memaparkannya. */}
      {currentAnnouncement && isHomePage && (
        <section className={cx('breaking-bar', currentAnnouncement.priority === 'urgent' && 'urgent')} aria-label="Pengumuman penting">
          <div className="container breaking-inner">
            <span className="breaking-label">
              <span className="breaking-dot" aria-hidden="true" />
              {currentAnnouncement.priority === 'urgent' ? 'PENTING' : 'PENGUMUMAN'}
            </span>
            <div className="breaking-copy">
              {currentAnnouncement.articleSlug ? <Link href={`/berita/${currentAnnouncement.articleSlug}`}>{currentAnnouncement.text}</Link> : <span>{currentAnnouncement.text}</span>}
            </div>
            {activeAnnouncements.length > 1 && (
              <div className="breaking-controls">
                <span>{(announcementIndex % activeAnnouncements.length) + 1}/{activeAnnouncements.length}</span>
                <button onClick={() => setAnnouncementIndex((index) => (index - 1 + activeAnnouncements.length) % activeAnnouncements.length)} aria-label="Pengumuman sebelumnya"><ChevronLeft size={17} /></button>
                <button onClick={() => setAnnouncementIndex((index) => (index + 1) % activeAnnouncements.length)} aria-label="Pengumuman seterusnya"><ChevronRight size={17} /></button>
              </div>
            )}
          </div>
        </section>
      )}

      {menuOpen && (
        <div className="drawer-layer" role="dialog" aria-modal="true" aria-label="Menu navigasi">
          <button className="drawer-backdrop" onClick={() => setMenuOpen(false)} aria-label="Tutup menu" />
          <div className="mobile-drawer">
            <div className="drawer-head"><strong>BERITA BUKIT KEPAYANG</strong><button className="icon-button" onClick={() => setMenuOpen(false)} aria-label="Tutup"><X /></button></div>
            <button className="drawer-search" onClick={() => { setMenuOpen(false); setSearchOpen(true); }}><Search size={18} /> Cari berita</button>
            <nav className="drawer-nav">
              <Link href="/">Utama</Link>
              {categories.map((category) => <Link key={category.id} href={`/kategori/${category.slug}`}>{category.name}</Link>)}
              <Link href="/galeri">Galeri Foto & Video</Link>
              <Link href="/laporan-khas">Laporan Khas</Link>
              <Link href="/dunia-perniagaan-digital">Dunia Perniagaan &amp; Digital</Link>
              <Link href="/arkib">Arkib Berita</Link>
            </nav>
            <div className="drawer-footer"><Link href="/tentang-kami">Tentang kami</Link><Link href="/polisi-editorial">Polisi editorial</Link><Link href="/admin">Masuk newsroom</Link></div>
          </div>
        </div>
      )}

      {searchOpen && (
        <div className="search-layer" role="dialog" aria-modal="true" aria-label="Carian berita">
          <button className="search-backdrop" onClick={() => setSearchOpen(false)} aria-label="Tutup carian" />
          <div className="search-panel">
            <div className="search-panel-head"><span className="eyebrow">ARKIB BERITA</span><button className="icon-button" onClick={() => setSearchOpen(false)} aria-label="Tutup"><X /></button></div>
            <h2>Apa yang ingin anda cari?</h2>
            <form onSubmit={submitSearch} className="search-form-large">
              <Search size={24} />
              <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari tajuk, isu atau aktiviti…" aria-label="Kata kunci carian" />
              <button type="submit" className="button button-primary">Cari</button>
            </form>
            {query.trim().length === 1 && <p className="muted">Taip sekurang-kurangnya dua aksara.</p>}
            {results.length > 0 && <div className="search-suggestions">{results.map((article) => <Link key={article.id} href={`/berita/${article.slug}`}><span>{article.title}</span><small>{formatDate(article.publishedAt)}</small></Link>)}</div>}
            {query.trim().length > 1 && results.length === 0 && <div className="empty-search"><p>Tiada padanan pantas. Cuba carian arkib penuh.</p><button onClick={submitSearch} className="text-link">Buka hasil carian</button></div>}
            {!query && <div className="popular-searches"><span>Terokai:</span>{['Komuniti', 'Pendidikan', 'Keselamatan', 'Ekonomi'].map((term) => <button key={term} onClick={() => setQuery(term)}>{term}</button>)}</div>}
            <p className="search-note">Carian merangkumi artikel yang diterbitkan pada peranti ini sahaja.</p>
          </div>
        </div>
      )}
    </>
  );
}
