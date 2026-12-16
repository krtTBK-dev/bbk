import type { Metadata, Viewport } from 'next';
import { NewsroomProvider } from '@/context/newsroom';
import { VersionGuard } from '@/components/version-guard';
import { AnalyticsTracker } from '@/components/analytics-tracker';
import './globals.css';
import './font-masthead.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://bbk.krtbukitkepayang.workers.dev';
const siteShareImage = 'https://i.postimg.cc/kgTMnzJd/Gemini-Generated-Image-rpb30crpb30crpb3.jpg';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Buletin Bukit Kepayang | Portal Berita & Info Komuniti KRT', template: '%s | Buletin Bukit Kepayang' },
  description: 'Portal rasmi berita, aktiviti kejiranan, dan laporan komuniti Kawasan Rukun Tetangga (KRT) Taman Bukit Kepayang, Seremban 2.',
  alternates: { canonical: '/' },
  applicationName: 'Buletin Bukit Kepayang',
  keywords: ['Bukit Kepayang', 'Seremban', 'KRT', 'berita komuniti', 'Negeri Sembilan'],
  openGraph: {
    type: 'website', locale: 'ms_MY', siteName: 'Buletin Bukit Kepayang',
    title: 'Buletin Bukit Kepayang - Info & Aktiviti Komuniti', description: 'Ikuti perkembangan terkini, program gotong-royong, sukan, dan pengumuman rasmi KRT Taman Bukit Kepayang.',
    url: '/', images: [{ url: siteShareImage, alt: 'Buletin Bukit Kepayang — Info dan aktiviti komuniti KRT Taman Bukit Kepayang' }],
  },
  twitter: { card: 'summary_large_image', title: 'Buletin Bukit Kepayang - Info & Aktiviti Komuniti', description: 'Ikuti perkembangan terkini, program gotong-royong, sukan, dan pengumuman rasmi KRT Taman Bukit Kepayang.', images: [siteShareImage] },
  robots: { index: true, follow: true },
  // Favicon & ikon peranti daripada ikon ringkas BBK (tiga kotak huruf).
  // Fail berada dalam app/ (favicon.ico, icon.png, apple-icon.png) supaya
  // Next.js menjana pautan <link rel="icon"> secara automatik.
  manifest: '/brand/site.webmanifest',
};

/**
 * GAYA KRITIKAL JENAMA — ditanam TERUS dalam HTML.
 *
 * Sebab: HTML dihantar dengan `Cache-Control: no-store`, tetapi dalam mod
 * pembangunan Next.js fail CSS dihidangkan pada URL TETAP
 * (app_globals_<hash>.css) yang TIDAK berubah apabila kandungannya berubah.
 * Pelayar yang sudah menyimpan CSS lama akan terus memaparkan masthead serif
 * dan logo BBK tanpa plat putih (logo hitam hilang pada latar gelap footer).
 *
 * Blok ini menjamin identiti jenama terpapar dengan betul walaupun fail CSS
 * luaran basi. Ia hanya menyentuh font & plat logo — tiada susun atur diubah.
 *
 * PENTING (Pusingan 37): nilai `font-weight` dan `letter-spacing` dahulunya
 * DIPAKSA dengan `!important` (700 / -.022em). Itu menimpa Pengurus Header &
 * Identiti Laman secara senyap — editor menukar ketebalan tetapi paparan kekal
 * 700. Kini nilai tersebut datang daripada pembolehubah CSS modul
 * (`--id-title-*`) dengan nilai lalai yang SAMA seperti sebelumnya, jadi rupa
 * asal tidak berubah tetapi editor benar-benar boleh mengawalnya.
 */
const CRITICAL_BRAND_CSS = `
@font-face{font-family:'Inter BBK';src:url('/fonts/inter-700.woff2?v=3') format('woff2');font-weight:700;font-style:normal;font-display:swap}
@font-face{font-family:'Inter BBK';src:url('/fonts/inter-800.woff2?v=3') format('woff2');font-weight:800;font-style:normal;font-display:swap}
.masthead .wordmark-title{font-family:var(--id-title-font,'Inter BBK','Inter',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif)!important;font-weight:var(--id-title-weight,800)!important;letter-spacing:var(--id-title-spacing,-.018em)!important}
.masthead .wordmark-official{font-family:'Inter BBK','Inter',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif!important;font-weight:700!important}
.masthead .wordmark-kicker{font-family:'Inter BBK','Inter',system-ui,sans-serif!important}
.footer-brandmark-icon{box-sizing:content-box!important;flex:0 0 auto!important;height:30px!important;width:auto!important;background:#FFFFFF!important;padding:4px 6px!important}
.footer-publisher-plate{display:inline-flex!important;align-items:center!important;background:#FFFFFF!important;padding:9px 13px!important;border:1px solid #4A554D!important}
.footer-publisher-plate img{display:block!important;flex:0 0 auto!important;height:38px!important;width:auto!important}
.footer-publisher{display:grid!important;gap:12px!important;justify-items:start!important}
.footer-brandmark-text strong{font-family:'Inter BBK','Inter',system-ui,sans-serif!important}
`;

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#174D38' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    /*
      suppressHydrationWarning pada <html> DAN <body>.
      ------------------------------------------------
      Atribut ini BUKAN pengaburan pepijat. Ia pembetulan yang tepat untuk
      keadaan tertentu:

      Pelayar dan sambungannya menyuntik atribut ke dalam elemen akar SEBELUM
      React dimuatkan. Contoh sebenar yang dilaporkan pada peranti mudah alih:

        <html lang="ms" __gcrremoteframetoken="5434814cfb1211827dc9cb5fec4d0810">

      `__gcrremoteframetoken` ialah token yang ditambah oleh pelayar itu
      sendiri (Chrome remote-frame), bukan oleh kod kita — `grep` seluruh
      projek tidak menemui rentetan itu. React membandingkan HTML pelayan
      (`<html lang="ms">`) dengan DOM sebenar (ada token tambahan) dan
      melaporkan:

        "A tree hydrated but some attributes of the server rendered HTML
         didn't match the client properties."

      Kerana atribut itu pada elemen akar, React tidak boleh tampal dan
      melaporkannya sebagai ralat. Tiada satu pun fail projek yang boleh
      membuangnya.

      `suppressHydrationWarning` memberitahu React supaya mengabaikan
      PERBEZAAN ATRIBUT pada elemen INI SAHAJA. Ia:
        - TIDAK menyembunyikan pepijat dalam komponen anak
        - TIDAK menyembunyikan perbezaan teks atau struktur
        - HANYA terpakai satu peringkat (elemen itu sendiri)

      Ralat hidrasi struktur sebenar — seperti bar pengumuman yang muncul
      selepas hidrasi — masih akan dilaporkan, dan dua punca sebenar itu
      (bar pengumuman & tetapan media sosial) sudah dibetulkan dengan betul
      dalam components/site-header.tsx.
    */
    <html lang="ms" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: CRITICAL_BRAND_CSS }} />
        {/*
          ID binaan ditulis ke dalam HTML. `VersionGuard` membandingkannya dengan
          ID yang dibakar ke dalam bundle klien. Jika berbeza, dokumen ini
          datang daripada binaan lama (biasanya cache pratonton) dan halaman
          dimuat semula sekali secara automatik — jadi ralat hidrasi "attributes
          didn't match" tidak lagi mengganggu.
        */}
        <meta name="bbk-build" content={process.env.NEXT_PUBLIC_BUILD_ID ?? ''} />
      </head>
      <body suppressHydrationWarning><VersionGuard /><AnalyticsTracker /><NewsroomProvider>{children}</NewsroomProvider></body>
    </html>
  );
}
