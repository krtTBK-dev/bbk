import Link from 'next/link';
import { CheckCircle2, ExternalLink, FileSearch, Mail, MapPin, MessageSquareText, Newspaper, ShieldAlert } from 'lucide-react';
import { EditorialForm } from './editorial-form';
import { ComplaintTracker } from './complaint-tracker';

export function ContactLayout({ type = 'contact' }: { type?: 'contact' | 'correction' | 'complaint' }) {
  const correction = type === 'correction';
  const complaint = type === 'complaint';
  const title = correction ? 'Pembetulan Berita' : complaint ? 'Aduan & Kepentingan Awam' : 'Hubungi Editor';
  const intro = correction ? 'Ketepatan ialah tanggungjawab kami. Semak proses pembetulan dan sediakan fakta serta sumber sokongan yang jelas.' : complaint ? 'Saluran editorial untuk isu kejiranan—dengan privasi, pengesahan dan peluang penjelasan kepada pihak berkaitan.' : 'Cadangkan liputan, semak fakta atau kongsi cerita yang mempunyai nilai kepada penduduk Bukit Kepayang.';
  return (
    <main className="contact-page">
      <header className="contact-hero"><div className="container"><span className="eyebrow">{correction ? 'KETELUSAN EDITORIAL' : complaint ? 'SUARA PENDUDUK' : 'MEJA EDITOR'}</span><h1>{title}</h1><p>{intro}</p></div></header>
      <div className="container contact-layout">
        <div className="contact-main"><EditorialForm type={type} />{complaint && <ComplaintTracker />}</div>
        <aside className="contact-aside">
          {correction ? <>
            <section><FileSearch size={24} /><h2>Bagaimana kami menyemak</h2><ol><li><span>1</span><p>Editor menyemak permintaan dan membandingkannya dengan bahan asas.</p></li><li><span>2</span><p>Wartawan atau sumber dihubungi untuk pengesahan tambahan jika perlu.</p></li><li><span>3</span><p>Kesalahan material dibetulkan dengan catatan dan tarikh kemas kini.</p></li></ol></section>
            <section className="contact-policy-note"><CheckCircle2 size={20} /><p>Kemas kini perkembangan berita tidak semestinya bermakna artikel asal salah. Catatan pembetulan digunakan bagi kesalahan fakta yang material.</p></section>
          </> : complaint ? <>
            <section><ShieldAlert size={24} /><h2>Sebelum membuat aduan</h2><p>Portal bukan perkhidmatan kecemasan. Untuk ancaman segera atau kejadian jenayah, hubungi pihak berkuasa melalui saluran rasmi.</p><ul><li>Jangan menuduh individu tanpa bukti.</li><li>Jangan siarkan maklumat peribadi.</li><li>Pihak yang disebut akan diberi peluang menjawab.</li></ul></section>
            <section className="contact-policy-note"><MessageSquareText size={20} /><p>Aduan disimpan secara sulit dalam Supabase untuk tindakan editor. Simpan nombor rujukan dan kod akses yang dipaparkan selepas penghantaran; kedua-duanya diperlukan untuk menyemak status dan jawapan.</p></section>
          </> : <>
            <section><Mail size={24} /><h2>Meja editor</h2><p>E-mel rasmi KRT Taman Bukit Kepayang. Butiran borang disediakan dalam aplikasi e-mel dan tidak disimpan oleh laman ini.</p><a className="text-link" href="mailto:krtbukitkepayang@gmail.com">krtbukitkepayang@gmail.com</a><span className="unverified-label">E-mel hanya dihantar selepas anda mengesahkannya dalam aplikasi e-mel.</span></section>
            <section><MapPin size={24} /><h2>Kawasan liputan</h2><p>Taman Bukit Kepayang<br />Seremban, Negeri Sembilan</p></section>
            <section id="media-sosial">
              <Newspaper size={24} />
              <h2>Media sosial rasmi</h2>
              <p>Saluran Facebook rasmi KRT Taman Bukit Kepayang. Instagram dan WhatsApp rasmi belum ditetapkan oleh pentadbir.</p>
              <a className="text-link" href="https://www.facebook.com/krttbk" target="_blank" rel="noreferrer">facebook.com/krttbk <ExternalLink size={14} /></a>
            </section>
          </>}
          <Link href="/polisi-editorial" className="text-link">Baca polisi editorial</Link>
        </aside>
      </div>
    </main>
  );
}
