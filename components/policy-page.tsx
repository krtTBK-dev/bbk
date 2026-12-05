import Link from 'next/link';
import { ArrowRight, FileCheck2, ShieldCheck } from 'lucide-react';

interface PolicySection { title: string; paragraphs?: string[]; points?: string[] }

export function PolicyPage({ eyebrow, title, intro, sections, type = 'editorial' }: { eyebrow: string; title: string; intro: string; sections: PolicySection[]; type?: 'editorial' | 'privacy' }) {
  return (
    <main className="policy-page">
      <header className="policy-hero"><div className="container"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{intro}</p><span className="policy-version">Versi pratonton · 4 Disember 2026</span></div></header>
      <div className="container policy-layout">
        <aside className="policy-toc"><span className="eyebrow">DALAM DOKUMEN INI</span>{sections.map((section, index) => <a key={section.title} href={`#section-${index + 1}`}><span>0{index + 1}</span>{section.title}</a>)}<div className="policy-help"><ShieldCheck size={22} /><p>Soalan tentang dasar ini?</p><Link href="/hubungi-editor">Hubungi editor <ArrowRight size={14} /></Link></div></aside>
        <article className="policy-document">
          <div className="policy-commitment"><FileCheck2 size={25} /><p>{type === 'editorial' ? 'Kami percaya kepercayaan pembaca dibina melalui ketepatan, keadilan dan ketelusan—bukan melalui tajuk sensasi.' : 'Dokumen ini menerangkan tingkah laku versi pratonton semasa. Ia akan dikemas kini sebelum backend dan perkhidmatan pihak ketiga diaktifkan.'}</p></div>
          {sections.map((section, index) => <section key={section.title} id={`section-${index + 1}`}><span className="policy-section-number">0{index + 1}</span><h2>{section.title}</h2>{section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}{section.points && <ul>{section.points.map((point) => <li key={point}>{point}</li>)}</ul>}</section>)}
          <div className="policy-footer-note"><strong>Nota pelaksanaan</strong><p>Dokumen ini ialah rangka dasar awal untuk semakan KRT. Ia tidak menggantikan nasihat undang-undang dan perlu diluluskan oleh pihak yang mempunyai mandat sebelum pelancaran rasmi.</p></div>
        </article>
      </div>
    </main>
  );
}
