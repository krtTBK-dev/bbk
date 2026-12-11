'use client';

import Link from 'next/link';
import { ArrowUpRight, Mail } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';

export function SiteFooter() {
  const { settings, bureaus, categories } = useNewsroom();
  const activeCategories = categories.filter((category) => category.active !== false);
  return (
    <footer className="site-footer">
      <div className="container footer-top">
        <div className="footer-brand">
          <Link href="/" className="footer-wordmark"><span>BULETIN</span>BUKIT KEPAYANG</Link>
          <p>Berita Kita. Cerita Kita. Komuniti Kita.</p>
          <p className="footer-description">Buletin digital komuniti yang merakam kehidupan, perkembangan dan suara penduduk Taman Bukit Kepayang.</p>
          {/* Logo rasmi organisasi media — berasingan daripada masthead akhbar. */}
          <Link href="/tentang-kami#logo-rasmi" className="footer-brandmark" aria-label="BBK — Media Rasmi KRT Taman Bukit Kepayang. Lihat butiran logo rasmi.">
            <img src="/brand/bbk-logo-full-transparent.png" alt="" width={1406} height={827} className="footer-brandmark-icon" />
            <span className="footer-brandmark-text">
              <strong>BBK</strong>
              <small>Media Rasmi KRT Taman Bukit Kepayang</small>
            </span>
          </Link>
          <div className="footer-socials">
            <a
              href={settings.facebookUrl || 'https://www.facebook.com/krttbk'}
              target="_blank"
              rel="noreferrer"
              className="social-fb"
              aria-label="Facebook rasmi KRT Taman Bukit Kepayang"
              title="Facebook rasmi KRT Taman Bukit Kepayang"
            >
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false">
                <path fill="currentColor" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.09 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.96h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.09 24 18.1 24 12.07Z" />
              </svg>
            </a>
            <a href={`mailto:${settings.contactEmail || 'krtbukitkepayang@gmail.com'}`} className="social-mail" aria-label="E-mel rasmi KRT Taman Bukit Kepayang" title="E-mel rasmi: krtbukitkepayang@gmail.com"><Mail size={18} /></a>
          </div>
        </div>
        <div className="footer-column">
          <h3>Bahagian Berita</h3>
          {activeCategories.slice(0, 6).map((category) => <Link key={category.id} href={`/kategori/${category.slug}`}>{category.name}</Link>)}
          <Link href="/arkib">Arkib berita</Link>
        </div>
        <div className="footer-column">
          <h3>Komuniti</h3>
          {activeCategories.slice(6).map((category) => <Link key={category.id} href={`/kategori/${category.slug}`}>{category.name}</Link>)}
          <Link href="/galeri">Galeri foto & video</Link>
          <Link href="/dunia-perniagaan-digital">Dunia Perniagaan &amp; Digital</Link>
        </div>
        <div className="footer-column footer-about-links">
          <h3>Penerbitan</h3>
          <Link href="/tentang-kami">Tentang kami <ArrowUpRight size={13} /></Link>
          <Link href="/tentang-kami#pasukan">Pasukan editorial <ArrowUpRight size={13} /></Link>
          <Link href="/hubungi-editor">Hubungi editor <ArrowUpRight size={13} /></Link>
          <Link href="/polisi-editorial">Polisi editorial <ArrowUpRight size={13} /></Link>
          <Link href="/polisi-privasi">Polisi privasi <ArrowUpRight size={13} /></Link>
          <Link href="/pembetulan-berita">Pembetulan berita <ArrowUpRight size={13} /></Link>
          <Link href="/admin">Newsroom KRT <ArrowUpRight size={13} /></Link>
        </div>

        {/*
          Pusingan 50 — arahan editor: isi RUANG KOSONG dalam footer-top
          (lajur keempat, di sebelah kanan pautan Penerbitan) dengan dua logo
          kecil dan satu poster kecil. Panel besar di jalur penerbit yang
          dibuat pada Pusingan 49 telah DIBUANG dan jalur itu dipulihkan.
        */}
        <div className="footer-marks" aria-label="Logo dan bahan promosi komuniti">
          <div className="footer-marks-row">
            <a
              className="footer-mark"
              href="/tentang-kami#logo-rasmi"
              title="KRT Taman Bukit Kepayang — Memperkasa Komuniti, Mengukuh Perpaduan"
            >
              <img
                src="/brand/krt/logo-krt-perisai.png"
                alt="Logo KRT Taman Bukit Kepayang"
                width={252}
                height={256}
                loading="lazy"
                decoding="async"
              />
            </a>
            <a
              className="footer-mark"
              href="/tentang-kami#logo-rasmi"
              title="Rukun Tetangga Taman Bukit Kepayang"
            >
              <img
                src="/brand/krt/logo-rukun-tetangga.png"
                alt="Logo Rukun Tetangga Taman Bukit Kepayang"
                width={256}
                height={247}
                loading="lazy"
                decoding="async"
              />
            </a>
          </div>
          <a
            className="footer-mark-poster"
            href="/tentang-kami#logo-rasmi"
            title="Poster Rukun Tetangga Taman Bukit Kepayang — Memperkasa Komuniti, Mengukuh Perpaduan"
          >
            <img
              src="/brand/krt/poster-krt-bukit-kepayang.jpg"
              alt="Poster Rukun Tetangga Taman Bukit Kepayang — Memperkasa Komuniti, Mengukuh Perpaduan"
              width={1200}
              height={675}
              loading="lazy"
              decoding="async"
            />
          </a>
        </div>
      </div>
      <div className="container footer-krt">
        <div className="footer-publisher">
          {/* Logo rasmi BBK pada jalur penerbit — lokasi paling menonjol dalam footer. */}
          <Link href="/tentang-kami#logo-rasmi" className="footer-publisher-plate" aria-label="BBK — Media Rasmi KRT Taman Bukit Kepayang">
            <img src="/brand/bbk-logo-full-transparent.png" alt="BBK — Media Rasmi KRT Taman Bukit Kepayang" width={1406} height={827} />
          </Link>
          <div className="footer-publisher-text"><span className="eyebrow">TENTANG PENERBIT</span><strong>Kawasan Rukun Tetangga Taman Bukit Kepayang</strong></div>
        </div>
        <p>Lapan biro KRT menjadi sumber liputan komuniti. Setiap laporan tertakluk pada semakan dan kelulusan akhir editor.</p>
        <span className="verification-note">{settings.organizationVerified ? 'Maklumat organisasi telah disahkan admin' : `${bureaus.length} biro · Maklumat organisasi belum disahkan`}</span>
      </div>
      <div className="footer-bottom">
        <div className="container"><span>© {new Date().getFullYear()} Buletin Bukit Kepayang</span><span>BBK — Media Rasmi KRT Taman Bukit Kepayang</span><span className="build-stamp" title="Penanda versi: jika teks ini menunjukkan versi lama, pelayar anda memaparkan cache lama.">Edisi v51 · 4 rencana + 10 laporan KRT</span></div>
      </div>
    </footer>
  );
}
