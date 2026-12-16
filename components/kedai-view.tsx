import Link from 'next/link';
import { ArrowRight, BadgeCheck, CircleDollarSign, ShieldCheck, Store } from 'lucide-react';

export function KedaiView() {
  return (
    <main className="kedai-page">
      <header className="kedai-hero"><div className="container kedai-hero-grid"><div>
        <span className="eyebrow">EKONOMI KOMUNITI · E-DAGANG</span>
        <h1>Dunia Perniagaan<br />&amp; <span className="hero-accent">Digital</span></h1>
        <p>Hab untuk menemukan perniagaan, produk dan perkhidmatan tempatan di Seremban serta seluruh Negeri Sembilan. Bermula dengan direktori yang disemak, kemudian berkembang kepada kedai digital dan jual beli dalam talian.</p>
        <div className="kedai-hero-actions"><Link href="/direktori-perniagaan" className="button button-gold">Jelajah direktori <ArrowRight size={16}/></Link><Link href="/direktori-perniagaan#daftar" className="text-link">Daftar perniagaan</Link></div>
      </div><div className="kedai-hero-art"><Store size={90} strokeWidth={1}/><span>LOKAL · DIGITAL</span><strong>DIKENALI.<br/>DIPERCAYAI.<br/>DISOKONG.</strong><small>Ruang ekonomi yang menghubungkan pelanggan dengan peniaga tempatan.</small></div></div></header>
      <section className="container kedai-principles">
        <div><BadgeCheck size={25}/><h2>Disahkan sebelum disenaraikan</h2><p>Maklumat asas perniagaan dan wakil disemak sebelum profil diterbitkan. Penyenaraian tidak bermaksud jaminan mutu produk atau perkhidmatan.</p></div>
        <div><ShieldCheck size={25}/><h2>Editorial kekal bebas</h2><p>Penyenaraian atau penajaan tidak menjamin liputan berita. Kandungan berbayar pada masa depan akan dilabel dengan jelas.</p></div>
        <div><CircleDollarSign size={25}/><h2>Penyertaan awal tanpa bayaran</h2><p>Tiada bayaran dikenakan untuk penyenaraian asas pada peringkat pengenalan. Sebarang model komersial memerlukan dasar dan kelulusan berasingan.</p></div>
      </section>
      <section className="container kedai-directory-callout"><div><span className="eyebrow">DIREKTORI PERNIAGAAN BBK</span><h2>Temui perniagaan sekitar anda.</h2><p>Cari mengikut kategori dan daerah. Buka profil peniaga dan hubungi mereka secara terus melalui WhatsApp.</p></div><Link href="/direktori-perniagaan" className="button button-primary">Buka direktori <ArrowRight size={16}/></Link></section>
      <section className="container kedai-roadmap"><span className="eyebrow">PEMBANGUNAN BERPERINGKAT</span><h2>Daripada direktori kepada marketplace.</h2><div className="kedai-roadmap-grid"><article><span>01</span><h3>Direktori</h3><p>Carian perniagaan, kategori, lokasi dan profil yang disahkan.</p><b>Fasa semasa</b></article><article><span>02</span><h3>Kedai digital</h3><p>Peniaga mengurus profil dan memaparkan katalog produk serta harga.</p><b>Fasa seterusnya</b></article><article><span>03</span><h3>Jual beli dalam sistem</h3><p>Pesanan, troli dan pembayaran hanya selepas operasi serta kawalan transaksi bersedia.</p><b>Fasa masa depan</b></article></div></section>
    </main>
  );
}
