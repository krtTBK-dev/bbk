'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Camera, CheckCircle2, Clock, FileText, ShieldCheck } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { formatDate, getCategoryName, isPublicArticle, readingTime } from '@/lib/utils';
import { recordKindMeta } from '@/lib/types';
import { ArticleByline, CategoryLabel, CompactHeadline, ContentLabelTag, DemoTag, ParentDemoLabel, RecordDateLine } from './news-card';
import { ShareButtons } from './share-buttons';

/**
 * Render penanda tebal `**...**` yang digunakan dalam badan artikel.
 * Tanpa ini, penanda muncul secara literal pada halaman artikel.
 * Hanya `**` disokong — tiada HTML mentah dibenarkan.
 */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((part, index) => part.startsWith('**') && part.endsWith('**')
        ? <strong key={index}>{part.slice(2, -2)}</strong>
        : <span key={index}>{part}</span>)}
    </>
  );
}

export function ArticleView({ slug }: { slug: string }) {
  const { articles, publishedArticles, trackEvent, hydrated } = useNewsroom();
  const trackedArticle = useRef('');
  const article = articles.find((item) => item.slug === slug);

  useEffect(() => {
    if (article && isPublicArticle(article) && trackedArticle.current !== article.id) {
      trackedArticle.current = article.id;
      trackEvent({ type: 'view', articleId: article.id });
    }
  }, [article, trackEvent]);

  if (!hydrated) return <div className="page-loading"><span /><p>Membuka laporan…</p></div>;

  if (!article || !isPublicArticle(article)) {
    return (
      <main className="container article-unavailable">
        <span className="eyebrow">ARTIKEL TIDAK TERSEDIA</span>
        <h1>Laporan ini belum diterbitkan.</h1>
        <p>Pautan mungkin telah berubah, artikel ditarik balik, atau laporan masih dalam proses semakan editor.</p>
        <Link href="/" className="button button-primary"><ArrowLeft size={17} /> Kembali ke muka hadapan</Link>
      </main>
    );
  }

  const paragraphs = article.body.split(/\n\s*\n/).filter(Boolean);
  const related = publishedArticles.filter((item) => item.id !== article.id && item.category === article.category).slice(0, 3);
  const moreNews = publishedArticles.filter((item) => item.id !== article.id && item.category !== article.category).slice(0, 2);
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: article.title, description: article.summary,
    image: [article.heroImage], datePublished: article.publishedAt, dateModified: article.correctedAt || article.updatedAt,
    author: [{ '@type': 'Person', name: article.reporterName }],
    publisher: { '@type': 'Organization', name: 'Berita Bukit Kepayang' },
    isAccessibleForFree: true,
  };

  return (
    <main className="article-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="container article-breadcrumb"><Link href="/">Utama</Link><span>/</span><Link href={`/kategori/${article.category}`}>{getCategoryName(article.category)}</Link><span>/</span><span>Laporan</span></div>
      <article>
        <header className="container article-header">
          <div className="article-header-inner">
            <div className="label-row article-labels"><CategoryLabel slug={article.category} />{article.specialReport && <span className="special-tag">LAPORAN KHAS</span>}{article.photoStory && <span className="special-tag">CERITA FOTO</span>}{article.sponsored && <span className="sponsored-tag">KANDUNGAN TAJAAN</span>}{article.demo && article.contentLabel && <ContentLabelTag label={article.contentLabel} />}{article.demo && <DemoTag />}</div>
            {article.demo && <div className="article-parent-demo"><ParentDemoLabel /></div>}
            {!article.demo && article.recordKind && (
              <div className="article-record-banner">
                <span className="article-record-kind">{recordKindMeta[article.recordKind].label}</span>
                <span className="article-record-sub">
                  {recordKindMeta[article.recordKind].description} <RecordDateLine article={article} />
                </span>
              </div>
            )}
            <h1>{article.title}</h1>
            <p className="article-deck">{article.summary}</p>
            <div className="article-header-meta">
              <div className="reporter-avatar">{article.reporterName.split(' ').map((word) => word[0]).join('').slice(0, 2)}</div>
              <div className="reporter-details"><span>Laporan oleh</span><strong>{article.reporterName}</strong></div>
              <div className="header-meta-divider" />
              <div className="publish-details"><span><CalendarDays size={15} /> {formatDate(article.publishedAt, true)}</span><span><Clock size={15} /> {readingTime(article.body)} minit bacaan</span></div>
            </div>
            {article.correctedAt && <div className="updated-note"><CheckCircle2 size={16} /><span>Dikemas kini pada {formatDate(article.correctedAt, true)}. <a href="#pembetulan">Lihat catatan pembetulan.</a></span></div>}
          </div>
        </header>

        <div className="container article-hero-wrap">
          <figure className="article-hero">
            <img src={article.heroImage} alt={article.title} />
            <figcaption>
              <Camera size={14} />
              <span>
                {article.imageCaptions?.[0] && <><strong className="caption-source">Kapsyen asal dokumen:</strong> {article.imageCaptions[0]} </>}
                {article.imageCredit}
              </span>
              {article.imageSourceUrl && <a href={article.imageSourceUrl} target="_blank" rel="noreferrer" onClick={() => trackEvent({ type: 'outbound_click', articleId: article.id, platform: 'image_source' })}>Sumber imej</a>}
            </figcaption>
          </figure>
        </div>

        <div className="container article-body-layout">
          <aside className="article-share-rail"><ShareButtons article={article} compact /></aside>
          <div className="article-body">
            {!article.demo && article.recordMeta && (
              <div className="article-record-meta">
                <h3>Butiran dokumen asal</h3>
                <dl>
                  <div><dt>Jenis rekod</dt><dd>{article.recordMeta.jenis}</dd></div>
                  <div><dt>Tarikh kejadian</dt><dd>{formatDate(article.recordDate ?? article.coverageDate)}</dd></div>
                  {article.recordMeta.masa && <div><dt>Masa</dt><dd>{article.recordMeta.masa}</dd></div>}
                  {article.recordMeta.tempat && <div><dt>Tempat</dt><dd>{article.recordMeta.tempat}</dd></div>}
                  {article.recordMeta.penganjur && <div><dt>Penganjur</dt><dd>{article.recordMeta.penganjur}</dd></div>}
                  {article.recordMeta.pengerusi && <div><dt>Pengerusi</dt><dd>{article.recordMeta.pengerusi}</dd></div>}
                  {article.recordMeta.pencatat && <div><dt>Pencatat</dt><dd>{article.recordMeta.pencatat}</dd></div>}
                  {article.recordMeta.hadir && <div><dt>Kehadiran</dt><dd>{article.recordMeta.hadir}</dd></div>}
                  <div><dt>Dokumen</dt><dd>{article.recordMeta.dokumen}</dd></div>
                </dl>
                <p className="article-record-note">
                  Artikel ini diolah daripada dokumen rasmi KRT Taman Bukit Kepayang dan dipaparkan mengikut tarikh kejadian sebenar.
                  Ia <strong>bukan berita terkini</strong>. Nama, tarikh, jawatan dan angka dikekalkan seperti dalam dokumen asal.
                </p>
              </div>
            )}
            {article.demo && (
              <div className="article-demo-warning">
                <strong>{article.contentLabel ? 'Bahan demonstrasi daripada kajian sumber awam' : 'Kandungan demonstrasi'}</strong>
                <p>
                  {article.contentLabel === 'rekod-terdahulu'
                    ? `Artikel ini merekod peristiwa yang telah berlaku${article.recordDate ? ` pada ${formatDate(article.recordDate)}` : ''}, berdasarkan sumber awam. Ia BUKAN berita terkini dan bukan liputan wartawan BBK.`
                    : article.contentLabel === 'rencana-latar'
                      ? 'Rencana latar ini disusun daripada sumber awam untuk memberi konteks tempatan. Ia bukan liputan wartawan BBK dan tiada kejadian baharu dilaporkan.'
                      : article.contentLabel === 'kajian-sumber-awam'
                        ? 'Artikel ini dibina daripada kajian sumber awam untuk demonstrasi portal. Ia bukan liputan wartawan BBK. Maklumat yang belum disahkan dinyatakan di dalam teks.'
                        : 'Artikel ini disediakan untuk menunjukkan struktur editorial. Ia bukan laporan kejadian sebenar yang telah disahkan.'}
                </p>
                <span className="storage-note">
                  <strong>Status sistem:</strong> kandungan ini disimpan dalam storan tempatan pelayar (localStorage) pada peranti ini sahaja.
                  Portal belum mempunyai backend, pangkalan data pelayan, atau pengesahan pengguna sebenar. Tiada data dihantar ke mana-mana pelayan.
                </span>
              </div>
            )}
            {paragraphs.map((paragraph, index) => (
              <div key={index}>
                <p className={index === 0 ? 'opening-paragraph' : ''}><RichText text={paragraph} /></p>
                {index === 1 && article.quote && (
                  <blockquote className="article-quote"><span>“</span><p>{article.quote.text}</p><footer><strong>{article.quote.speaker}</strong>{article.quote.designation && <small>{article.quote.designation}</small>}</footer></blockquote>
                )}
              </div>
            ))}
            {article.additionalImages.length > 0 && (
              <div className="article-additional-media">
                {article.additionalImages.map((image, index) => (
                  <figure key={`${image}-${index}`}>
                    <img src={image} alt={`Gambar tambahan ${index + 1} untuk ${article.title}`} />
                    <figcaption>
                      {article.imageCaptions?.[index + 1]
                        ? <><strong className="caption-source">Kapsyen asal dokumen:</strong> {article.imageCaptions[index + 1]}</>
                        : `Gambar tambahan ${index + 1} · ${article.imageCredit}`}
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
            {article.videoUrl && <div className="article-video-link"><FileText size={19} /><div><strong>Media video laporan</strong><a href={article.videoUrl} target="_blank" rel="noreferrer" onClick={() => trackEvent({ type: 'outbound_click', articleId: article.id, platform: 'video' })}>Buka pautan video <ArrowRight size={14} /></a></div></div>}
            <div className="article-sources"><ShieldCheck size={20} /><div><h3>Sumber & semakan</h3><p>{article.sources}</p><small>Maklumat sumber dipaparkan mengikut kebenaran dan pertimbangan privasi editor.</small></div></div>
            {article.replacementNote && article.demo && <div className="article-replacement-note"><FileText size={19} /><div><h3>Nota kepada editor</h3><p>{article.replacementNote}</p><small>Nota ini untuk kegunaan dalaman newsroom dan dipaparkan sebagai sebahagian daripada demonstrasi integriti kandungan.</small></div></div>}
            {article.correctionNote && <div className="correction-note" id="pembetulan"><h3>Catatan pembetulan</h3><p>{article.correctionNote}</p><span>{formatDate(article.correctedAt, true)}</span></div>}
            <div className="article-end-mark"><span>BBK</span></div>
            <ShareButtons article={article} />
            <div className="article-feedback"><p>Terdapat fakta yang perlu dibetulkan?</p><Link href={`/pembetulan-berita?artikel=${article.slug}`}>Minta pembetulan berita <ArrowRight size={15} /></Link></div>
          </div>
          <aside className="article-aside">
            <div className="article-aside-box"><span className="eyebrow">DALAM BAHAGIAN INI</span><h3>{getCategoryName(article.category)}</h3>{related.map((item) => <CompactHeadline key={item.id} article={item} />)}<Link className="text-link" href={`/kategori/${article.category}`}>Lihat semua berita <ArrowRight size={14} /></Link></div>
          </aside>
        </div>
      </article>

      <section className="related-news-section">
        <div className="container">
          <div className="section-heading"><div><span className="eyebrow">TERUS MEMBACA</span><h2>Artikel Berkaitan</h2></div><Link href="/arkib">Semua berita <ArrowRight size={16} /></Link></div>
          <div className="related-news-grid">{[...related, ...moreNews].slice(0, 4).map((item) => <div key={item.id}><Link href={`/berita/${item.slug}`} className="related-image"><img src={item.heroImage} alt="" /></Link><CategoryLabel slug={item.category} /><h3><Link href={`/berita/${item.slug}`}>{item.title}</Link></h3><ArticleByline article={item} time={false} /></div>)}</div>
        </div>
      </section>
    </main>
  );
}
