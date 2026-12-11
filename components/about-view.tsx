'use client';

import Link from 'next/link';
import { ArrowRight, BadgeCheck, BookOpenText, CheckCircle2, Eye, FilePenLine, ShieldCheck, Users } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';

export function AboutView() {
  const { bureaus, reporters, settings } = useNewsroom();
  return (
    <main className="about-page">
      <header className="about-hero">
        <div className="container">
          <span className="eyebrow">TENTANG PENERBITAN</span>
          <h1>Merekod peristiwa.<br />Mengangkat suara komuniti.</h1>
          <p><strong>Buletin Bukit Kepayang</strong> ialah penerbitan digital komuniti yang diterbitkan oleh <strong>BBK — Media Rasmi KRT Taman Bukit Kepayang</strong>. Kami melaporkan perkembangan setempat, mengetengahkan kisah masyarakat serta merakam aktiviti, pencapaian dan perubahan yang membentuk kehidupan komuniti.</p>
        </div>
      </header>
      {/*
        PERNYATAAN PENERBIT — teks rasmi yang dibekalkan oleh editor.
        Fakta (penerbit, biro pengurusan, sesi) dikekalkan tepat seperti
        yang diberikan; tiada tambahan dakwaan baharu.
      */}
      <section className="container about-publisher-statement">
        <div className="about-statement-body">
          <p>Buletin Bukit Kepayang diterbitkan oleh <strong>BBK — Media Rasmi KRT Taman Bukit Kepayang</strong>, dengan pengurusan dan penyelarasan operasi penerbitan dikendalikan oleh <strong>Biro Ekonomi dan Keusahawanan KRT</strong>.</p>
          <p>Sebagai wadah informasi dan dokumentasi komuniti, Buletin Bukit Kepayang berperanan menyampaikan berita, mendokumentasikan sejarah setempat serta mengangkat suara dan aspirasi penduduk.</p>
          <p>Daripada perkembangan kejiranan hingga isu setempat, kami komited untuk membina sebuah platform media komuniti yang informatif, bertanggungjawab dan dekat dengan masyarakat.</p>
          <p className="about-statement-motto"><em>Berita Kita. Cerita Kita. Komuniti Kita.</em></p>
        </div>
      </section>
      <section className="container about-intro"><div className="about-intro-title"><span className="eyebrow">MANDAT EDITORIAL</span><h2>Bukan sekadar papan aktiviti.<br />Sebuah rekod hidup komuniti.</h2></div><div className="about-intro-copy"><p>Kami melaporkan isu yang memberi maklumat berguna kepada penduduk: keselamatan, pendidikan, ekonomi, kesihatan, pembangunan, sukan, agama dan kehidupan sosial.</p><p>Setiap laporan perlu mempunyai fakta yang jelas, sumber yang bertanggungjawab dan nilai kepada pembaca. Aktiviti tidak diterbitkan semata-mata kerana ia berlaku; ia perlu menerangkan mengapa ia penting kepada komuniti.</p><Link href="/polisi-editorial" className="text-link">Baca polisi editorial <ArrowRight size={16} /></Link></div></section>
      <section className="about-values"><div className="container"><div className="section-heading inverse"><div><span className="eyebrow">PRINSIP KAMI</span><h2>Kepercayaan sebelum tumpuan.</h2></div></div><div className="values-grid"><div><ShieldCheck /><span>01</span><h3>Sahkan dahulu</h3><p>Fakta, nama, tarikh dan tuntutan disemak sebelum diterbitkan.</p></div><div><Eye /><span>02</span><h3>Jelas & adil</h3><p>Fakta, pendapat dan dakwaan dibezakan. Pihak berkaitan diberi ruang menjawab.</p></div><div><Users /><span>03</span><h3>Maruah penduduk</h3><p>Privasi, persetujuan gambar dan perlindungan kanak-kanak diutamakan.</p></div><div><BookOpenText /><span>04</span><h3>Berguna kepada pembaca</h3><p>Berita membantu penduduk memahami isu dan mengambil tindakan yang wajar.</p></div></div></div></section>
      {settings.organizationVerified && reporters.length > 0 && (
        <section className="container newsroom-structure" id="pasukan"><div className="section-heading"><div><span className="eyebrow">STRUKTUR BILIK BERITA</span><h2>Pasukan editorial</h2></div></div><div className="structure-grid"><div className="structure-editor"><FilePenLine size={28} /><span className="eyebrow">KETUA EDITOR</span><h3>{settings.editorName}</h3><p>Menentukan tugasan, menyemak fakta, mengedit laporan, meluluskan penerbitan dan menjaga standard editorial.</p><span className="structure-status">Disahkan</span></div><div className="structure-reporters"><span className="eyebrow">PASUKAN LAPANGAN</span><h3>Wartawan</h3><p>Wartawan menerima tugasan, membuat liputan dan menghantar laporan. Mereka tidak mempunyai kuasa penerbitan akhir.</p><div className="reporter-placeholder-list">{reporters.filter((reporter) => reporter.active).map((reporter, index) => <div key={reporter.id}><span>{String(index + 1).padStart(2, '0')}</span><strong>{reporter.name}</strong><small>Wartawan</small></div>)}</div></div></div></section>
      )}
      {settings.organizationVerified && bureaus.length > 0 && (
        <section className="bureau-section" id="biro"><div className="container"><div className="section-heading"><div><span className="eyebrow">JARINGAN LIPUTAN</span><h2>Biro liputan komuniti</h2><p>Biro menjadi sumber berita dan penghubung liputan. Kuasa penerbitan kekal pada Ketua Editor.</p></div></div><div className="bureau-public-grid">{bureaus.filter((bureau) => bureau.verified).map((bureau, index) => <article key={bureau.id}><span className="bureau-number">{String(index + 1).padStart(2, '0')}</span><h3>{bureau.name}</h3><div className="bureau-tags">{bureau.coverage.slice(0, 4).map((item) => <span key={item}>{item}</span>)}</div><p className="bureau-public-members"><BadgeCheck size={14} /> {bureau.members.join(' · ')}</p></article>)}</div></div></section>
      )}
      <section className="container brand-identity-section" id="logo-rasmi">
        <div className="section-heading">
          <div><span className="eyebrow">IDENTITI ORGANISASI</span><h2>Dua jenama, satu mandat</h2></div>
        </div>
        <div className="brand-identity-grid">
          <figure className="brand-card brand-card-organisation">
            <div className="brand-logo-plate">
              <img src="/brand/bbk-logo-full-transparent.png" alt="BBK — Media Rasmi KRT Taman Bukit Kepayang" width={1406} height={827} />
            </div>
            <figcaption>
              <span className="brand-role">ORGANISASI MEDIA</span>
              <h3>BBK — Media Rasmi KRT Taman Bukit Kepayang</h3>
              <p>Entiti media rasmi yang menerbitkan, menyunting dan bertanggungjawab terhadap kandungan. Logo rasmi BBK menggunakan kotak hitam, huruf putih dan teks hijau gelap. Versi telus ini digunakan pada portal dengan nisbah asal dikekalkan.</p>
              <dl className="brand-specs">
                <div><dt>Warna</dt><dd>Hitam <code>#000000</code> · Putih <code>#FFFFFF</code> · Hijau gelap <code>#00311E</code></dd></div>
                <div><dt>Ikon ringkas</dt><dd>Tiga kotak hitam berhuruf putih untuk favicon dan saiz kecil</dd></div>
              </dl>
            </figcaption>
          </figure>
          <figure className="brand-card brand-card-publication">
            <div className="brand-masthead-plate" role="img" aria-label="Masthead rasmi Buletin Bukit Kepayang" style={{ display: 'grid', placeItems: 'center', minHeight: 112, padding: 18 }}>
              <strong className="brand-masthead-title">BULETIN<br />BUKIT KEPAYANG</strong>
            </div>
            <figcaption>
              <span className="brand-role">NAMA PENERBITAN</span>
              <h3>Buletin Bukit Kepayang</h3>
              <p>Nama penerbitan digital yang diterbitkan oleh BBK — Media Rasmi KRT Taman Bukit Kepayang. Identiti organisasi BBK dan nama penerbitan ini kekal berasingan.</p>
              <dl className="brand-specs">
                <div><dt>Slogan</dt><dd>Berita Kita. Cerita Kita. Komuniti Kita.</dd></div>
                <div><dt>Warna portal</dt><dd>Hijau hutan <code>#174D38</code> · Emas <code>#D6B56D</code> · Putih</dd></div>
              </dl>
            </figcaption>
          </figure>
        </div>
        <p className="brand-relationship-note">
          <strong>Hubungan:</strong> Buletin Bukit Kepayang diterbitkan oleh BBK — Media Rasmi KRT Taman Bukit Kepayang.
          Logo organisasi tidak menggantikan masthead akhbar, dan tema portal tidak diubah mengikut warna logo.
        </p>
      </section>

      <section className="container sustainability-section"><div><span className="eyebrow">KELESTARIAN MEDIA</span><h2>Ruang untuk berkembang,<br />tanpa menggadai kepercayaan.</h2></div><div><p>Seni bina portal menyediakan ruang masa hadapan untuk penajaan berita, iklan perniagaan tempatan, direktori premium, e-dagang perniagaan tempatan dan kandungan komersial berlabel. Semua bentuk tajaan mesti jelas dibezakan daripada berita editorial.</p><ul><li><CheckCircle2 size={16} /> Tiada iklan atau penaja rekaan dipaparkan.</li><li><CheckCircle2 size={16} /> Tiada pembayaran atau kutipan wang aktif.</li><li><CheckCircle2 size={16} /> Monetisasi hanya selepas mandat, pemilikan dan penerima hasil ditetapkan KRT.</li></ul><Link href="/dunia-perniagaan-digital" className="button button-primary">Dunia Perniagaan &amp; Digital <ArrowRight size={16} /></Link></div></section>
    </main>
  );
}
