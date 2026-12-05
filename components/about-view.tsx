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
          <p><strong>Berita Bukit Kepayang (BBK)</strong> ialah sebuah akhbar digital komuniti dan media rasmi KRT Taman Bukit Kepayang. Kami melaporkan perkembangan setempat, mengetengahkan kisah masyarakat serta merakam aktiviti, pencapaian dan perubahan yang membentuk kehidupan komuniti.</p>
        </div>
      </header>
      {/*
        PERNYATAAN PENERBIT — teks rasmi yang dibekalkan oleh editor.
        Fakta (penerbit, biro pengurusan, sesi) dikekalkan tepat seperti
        yang diberikan; tiada tambahan dakwaan baharu.
      */}
      <section className="container about-publisher-statement">
        <div className="about-statement-body">
          <p>BBK diterbitkan oleh <strong>Kawasan Rukun Tetangga (KRT) Taman Bukit Kepayang</strong>, dengan pengurusan dan penyelarasan operasi penerbitan dikendalikan oleh <strong>Biro Ekonomi dan Keusahawanan KRT</strong>.</p>
          <p>Sebagai wadah informasi dan dokumentasi komuniti, BBK berperanan menyampaikan berita, mendokumentasikan sejarah setempat serta mengangkat suara dan aspirasi penduduk.</p>
          <p>Daripada perkembangan kejiranan hingga isu setempat, kami komited untuk membina sebuah platform media komuniti yang informatif, bertanggungjawab dan dekat dengan masyarakat.</p>
          <p className="about-statement-motto"><em>Berita Kita. Cerita Kita. Komuniti Kita.</em></p>
        </div>
      </section>
      <section className="container about-intro"><div className="about-intro-title"><span className="eyebrow">MANDAT EDITORIAL</span><h2>Bukan sekadar papan aktiviti.<br />Sebuah rekod hidup komuniti.</h2></div><div className="about-intro-copy"><p>Kami melaporkan isu yang memberi maklumat berguna kepada penduduk: keselamatan, pendidikan, ekonomi, kesihatan, pembangunan, sukan, agama dan kehidupan sosial.</p><p>Setiap laporan perlu mempunyai fakta yang jelas, sumber yang bertanggungjawab dan nilai kepada pembaca. Aktiviti tidak diterbitkan semata-mata kerana ia berlaku; ia perlu menerangkan mengapa ia penting kepada komuniti.</p><Link href="/polisi-editorial" className="text-link">Baca polisi editorial <ArrowRight size={16} /></Link></div></section>
      <section className="about-values"><div className="container"><div className="section-heading inverse"><div><span className="eyebrow">PRINSIP KAMI</span><h2>Kepercayaan sebelum tumpuan.</h2></div></div><div className="values-grid"><div><ShieldCheck /><span>01</span><h3>Sahkan dahulu</h3><p>Fakta, nama, tarikh dan tuntutan disemak sebelum diterbitkan.</p></div><div><Eye /><span>02</span><h3>Jelas & adil</h3><p>Fakta, pendapat dan dakwaan dibezakan. Pihak berkaitan diberi ruang menjawab.</p></div><div><Users /><span>03</span><h3>Maruah penduduk</h3><p>Privasi, persetujuan gambar dan perlindungan kanak-kanak diutamakan.</p></div><div><BookOpenText /><span>04</span><h3>Berguna kepada pembaca</h3><p>Berita membantu penduduk memahami isu dan mengambil tindakan yang wajar.</p></div></div></div></section>
      <section className="container newsroom-structure" id="pasukan"><div className="section-heading"><div><span className="eyebrow">STRUKTUR BILIK BERITA</span><h2>Siapa di sebalik laporan</h2></div></div><div className="structure-grid"><div className="structure-editor"><FilePenLine size={28} /><span className="eyebrow">KETUA EDITOR</span><h3>{settings.organizationVerified ? settings.editorName : 'Nama menunggu pengesahan'}</h3><p>Menentukan tugasan, menyemak fakta, mengedit laporan, meluluskan penerbitan dan menjaga standard editorial.</p><span className="structure-status">{settings.organizationVerified ? 'Disahkan admin' : 'Struktur awal · belum disahkan untuk penerbitan awam'}</span></div><div className="structure-reporters"><span className="eyebrow">PASUKAN LAPANGAN</span><h3>Tiga akaun wartawan</h3><p>Wartawan menerima tugasan, membuat liputan, merakam media, menemu bual sumber dan menghantar laporan. Mereka tidak mempunyai kuasa penerbitan akhir.</p><div className="reporter-placeholder-list">{reporters.map((reporter, index) => <div key={reporter.id}><span>0{index + 1}</span><strong>{settings.organizationVerified ? reporter.name : `Akaun Wartawan ${index + 1}`}</strong><small>{reporter.active ? 'Akaun disediakan' : 'Tidak aktif'}</small></div>)}</div></div></div></section>
      <section className="bureau-section" id="biro"><div className="container"><div className="section-heading"><div><span className="eyebrow">JARINGAN LIPUTAN</span><h2>Lapan biro, lapan lensa komuniti</h2><p>Biro menjadi sumber berita dan penghubung liputan. Kuasa penerbitan tidak serta-merta diberikan kepada ahli biro.</p></div></div><div className="bureau-public-grid">{bureaus.map((bureau, index) => <article key={bureau.id}><span className="bureau-number">0{index + 1}</span><h3>{bureau.name}</h3><div className="bureau-tags">{bureau.coverage.slice(0, 4).map((item) => <span key={item}>{item}</span>)}</div>{bureau.verified ? <p className="bureau-public-members"><BadgeCheck size={14} /> {bureau.members.join(' · ')}</p> : <p className="bureau-unverified">Keahlian belum disahkan untuk paparan awam</p>}</article>)}</div></div></section>
      <section className="container brand-identity-section" id="logo-rasmi">
        <div className="section-heading">
          <div><span className="eyebrow">IDENTITI ORGANISASI</span><h2>Dua jenama, satu mandat</h2></div>
        </div>
        <div className="brand-identity-grid">
          <figure className="brand-card brand-card-organisation">
            <div className="brand-logo-plate">
              <img src="/brand/bbk-logo-merah-transparent.png" alt="BBK — Media Rasmi KRT Taman Bukit Kepayang" width={1456} height={870} />
            </div>
            <figcaption>
              <span className="brand-role">ORGANISASI MEDIA</span>
              <h3>BBK — Media Rasmi KRT Taman Bukit Kepayang</h3>
              <p>Entiti media rasmi yang menerbitkan, menyunting dan bertanggungjawab terhadap kandungan. Logo ini digunakan pada dokumen rasmi, bahan penerbitan, imej profil dan watermark video. Versi merah menggantikan versi hijau pada seluruh portal.</p>
              <dl className="brand-specs">
                <div><dt>Warna</dt><dd>Hitam <code>#000000</code> · Putih <code>#FFFFFF</code> · Merah <code>#8C0604</code></dd></div>
                <div><dt>Ikon ringkas</dt><dd>Tiga kotak huruf BBK (merah) untuk favicon dan saiz kecil</dd></div>
              </dl>
            </figcaption>
          </figure>
          <figure className="brand-card brand-card-publication">
            <div className="brand-masthead-plate">
              <span className="wordmark-kicker">BERITA</span>
              <span className="brand-masthead-title">BUKIT KEPAYANG</span>
              <span className="wordmark-rule"><i /></span>
              <span className="wordmark-official">AKHBAR DIGITAL KOMUNITI</span>
            </div>
            <figcaption>
              <span className="brand-role">NAMA JENAMA AKHBAR</span>
              <h3>Berita Bukit Kepayang</h3>
              <p>Nama penerbitan akhbar digital. Masthead ini ialah identiti utama muka hadapan portal dan tidak menggunakan logo BBK bagi menggantikannya.</p>
              <dl className="brand-specs">
                <div><dt>Slogan</dt><dd>Berita Kita. Cerita Kita. Komuniti Kita.</dd></div>
                <div><dt>Warna portal</dt><dd>Hijau hutan <code>#174D38</code> · Emas <code>#D6B56D</code> · Putih</dd></div>
              </dl>
            </figcaption>
          </figure>
        </div>
        <p className="brand-relationship-note">
          <strong>Hubungan:</strong> Berita Bukit Kepayang diterbitkan oleh BBK — Media Rasmi KRT Taman Bukit Kepayang.
          Logo organisasi tidak menggantikan masthead akhbar, dan tema portal tidak diubah mengikut warna logo.
        </p>
      </section>

      <section className="container sustainability-section"><div><span className="eyebrow">KELESTARIAN MEDIA</span><h2>Ruang untuk berkembang,<br />tanpa menggadai kepercayaan.</h2></div><div><p>Seni bina portal menyediakan ruang masa hadapan untuk penajaan berita, iklan perniagaan tempatan, direktori premium, e-dagang perniagaan tempatan dan kandungan komersial berlabel. Semua bentuk tajaan mesti jelas dibezakan daripada berita editorial.</p><ul><li><CheckCircle2 size={16} /> Tiada iklan atau penaja rekaan dipaparkan.</li><li><CheckCircle2 size={16} /> Tiada pembayaran atau kutipan wang aktif.</li><li><CheckCircle2 size={16} /> Monetisasi hanya selepas mandat, pemilikan dan penerima hasil ditetapkan KRT.</li></ul><Link href="/dunia-perniagaan-digital" className="button button-primary">Dunia Perniagaan &amp; Digital <ArrowRight size={16} /></Link></div></section>
    </main>
  );
}
