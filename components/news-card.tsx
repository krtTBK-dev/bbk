import Link from 'next/link';
import { ArrowRight, Clock, Images } from 'lucide-react';
import type { Article } from '@/lib/types';
import { recordKindMeta } from '@/lib/types';
import { cx, formatDate, formatShortDate, getCategoryName, readingTime } from '@/lib/utils';

/**
 * Label jenis rekod rasmi KRT: REKOD AKTIVITI KRT / REKOD MESYUARAT KRT /
 * ARKIB KOMUNITI. Metadata ini menandakan jenis rekod komuniti yang disahkan daripada dokumen rasmi.
 */
export function RecordKindTag({ kind }: { kind?: string }) {
  if (!kind || !(kind in recordKindMeta)) return null;
  const meta = recordKindMeta[kind as keyof typeof recordKindMeta];
  return <span className={`record-kind-tag record-kind-${kind}`}>{meta.label}</span>;
}

/**
 * Tarikh kejadian sebenar bagi artikel rekod rasmi. Artikel ini TIDAK boleh
 * dipaparkan seolah-olah berita terkini, jadi tarikh kejadian didahulukan
 * daripada tarikh paparan.
 */
export function RecordDateLine({ article, compact = false }: { article: Article; compact?: boolean }) {
  const date = article.recordDate ?? article.coverageDate;
  if (!date) return null;
  return (
    <span className={cx('record-date-line', compact && 'compact')}>
      <Clock size={compact ? 11 : 12} /> Kejadian {formatDate(date)}
    </span>
  );
}

/** Paparkan metadata tarikh bagi laporan rasmi KRT. */
export function RecordMetadataRow({ article }: { article: Article }) {
  if (!article.recordKind && !article.recordDate && !article.contentLabel && !article.demo) return null;
  return (
    <div className="record-label-row record-label-row">
      <RecordKindTag kind={article.recordKind} />
      <RecordDateLine article={article} compact />
      <ContentLabelTag label={article.contentLabel} demo={article.demo} />
    </div>
  );
}

/**
 * Label integriti kandungan untuk artikel berasaskan kajian sumber awam.
 * Membezakan bahan kajian daripada laporan wartawan sendiri.
 * Nilai label datang daripada `article.contentLabel` (lihat lib/types.ts).
 */
export function ContentLabelTag({ label, demo = false }: { label?: string; demo?: boolean }) {
  if (demo) return <span className="content-label-tag demo-content-label">CONTOH KANDUNGAN · BUKAN LAPORAN SEBENAR</span>;
  if (!label) return null;
  const labels: Record<string, string> = {
    'kajian-sumber-awam': 'KAJIAN SUMBER AWAM',
    'rencana-latar': 'RENCANA LATAR',
    'rekod-terdahulu': 'ARKIB KOMUNITI',
  };
  const text = labels[label];
  return text ? <span className="content-label-tag">{text}</span> : null;
}

export function CategoryLabel({ slug, inverse = false }: { slug: string; inverse?: boolean }) {
  return <span className={cx('category-label', inverse && 'inverse')}>{getCategoryName(slug)}</span>;
}

export function ArticleByline({ article, inverse = false, time = true }: { article: Article; inverse?: boolean; time?: boolean }) {
  return (
    <div className={cx('article-byline', inverse && 'inverse')}>
      <span>Oleh <strong>{article.reporterName}</strong></span>
      <i />
      <span>{formatDate(article.publishedAt, time)}</span>
    </div>
  );
}

export function LeadStory({ article }: { article: Article }) {
  return (
    <article className="lead-story">
      <Link href={`/berita/${article.slug}`} className="lead-image-link">
        <img src={article.heroImage} alt="" className="lead-image" />
        <span className="image-corner-label">LAPORAN UTAMA</span>
      </Link>
      <div className="lead-content">
        <div className="label-row"><CategoryLabel slug={article.category} /></div><RecordMetadataRow article={article} />
        <h1><Link href={`/berita/${article.slug}`}>{article.title}</Link></h1>
        <p>{article.summary}</p>
        <ArticleByline article={article} />
        <Link className="read-more-link" href={`/berita/${article.slug}`}>Baca laporan penuh <ArrowRight size={17} /></Link>
      </div>
    </article>
  );
}

export function SecondaryStory({ article, showImage = true }: { article: Article; showImage?: boolean }) {
  return (
    <article className="secondary-story">
      {showImage && <Link href={`/berita/${article.slug}`} className="secondary-image-link"><img src={article.heroImage} alt="" /></Link>}
      <div>
        <div className="label-row"><CategoryLabel slug={article.category} /></div><RecordMetadataRow article={article} />
        <h3><Link href={`/berita/${article.slug}`}>{article.title}</Link></h3>
        <p>{article.summary}</p>
        <ArticleByline article={article} time={false} />
      </div>
    </article>
  );
}

export function NewsListItem({ article, index }: { article: Article; index?: number }) {
  return (
    <article className="news-list-item">
      {typeof index === 'number' && <span className="news-index">{String(index + 1).padStart(2, '0')}</span>}
      <Link href={`/berita/${article.slug}`} className="news-list-image"><img src={article.heroImage} alt="" />{article.photoStory && <span><Images size={14} /></span>}</Link>
      <div className="news-list-content">
        <div className="label-row"><CategoryLabel slug={article.category} /></div><RecordMetadataRow article={article} />
        <h3><Link href={`/berita/${article.slug}`}>{article.title}</Link></h3>
        <p>{article.summary}</p>
        <div className="list-meta"><span>{article.reporterName}</span><span>{formatDate(article.publishedAt, true)}</span></div>
      </div>
    </article>
  );
}

export function CompactHeadline({ article, number, showDate = true }: { article: Article; number?: number; showDate?: boolean }) {
  return (
    <article className={`compact-headline${article.lead ? ' compact-headline-lead' : ''}`}>
      {number !== undefined && <span className="compact-number">{String(number + 1).padStart(2, '0')}</span>}
      <div>
        <CategoryLabel slug={article.category} />
        {article.recordKind && <RecordKindTag kind={article.recordKind} />}
        <ContentLabelTag label={article.contentLabel} demo={article.demo} />
        <h4>
          <Link href={`/berita/${article.slug}`}>{article.title}</Link>
          {article.lead && <span className="latest-badge">TERKINI</span>}
        </h4>
        {showDate && (
          <span className="compact-date">
            {/* Laporan KRT dipaparkan mengikut TARIKH KEJADIAN, bukan tarikh
                artikel disusun — supaya susunan kronologi di muka hadapan
                boleh disahkan pembaca dan rekod lama tidak kelihatan baharu. */}
            {article.recordDate ? `Kejadian ${formatShortDate(article.recordDate)}` : formatShortDate(article.publishedAt)} · {article.reporterName}
          </span>
        )}
      </div>
    </article>
  );
}

export function StandardStory({ article, feature = false }: { article: Article; feature?: boolean }) {
  return (
    <article className={cx('standard-story', feature && 'featured')}>
      <Link href={`/berita/${article.slug}`} className="standard-image"><img src={article.heroImage} alt="" />{article.photoStory && <span className="photo-count"><Images size={15} /> Cerita foto</span>}</Link>
      <div className="standard-content">
        <div className="label-row"><CategoryLabel slug={article.category} /></div><RecordMetadataRow article={article} />
        <h3><Link href={`/berita/${article.slug}`}>{article.title}</Link></h3>
        <p>{article.summary}</p>
        <div className="standard-meta"><span>{formatShortDate(article.publishedAt)}</span><span><Clock size={13} /> {readingTime(article.body)} minit</span></div>
      </div>
    </article>
  );
}
