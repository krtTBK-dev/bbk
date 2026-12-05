import Link from 'next/link';
import { ArrowRight, Clock, Images } from 'lucide-react';
import type { Article } from '@/lib/types';
import { recordKindMeta } from '@/lib/types';
import { cx, formatDate, formatShortDate, getCategoryName, readingTime } from '@/lib/utils';

export function DemoTag() {
  return <span className="demo-tag">DEMO</span>;
}

/** Teks label induk — satu sumber kebenaran untuk semua paparan. */
export const PARENT_DEMO_LABEL = 'KANDUNGAN DEMO — BUKAN LIPUTAN RASMI BBK';

/**
 * LABEL INDUK untuk artikel demonstrasi.
 *
 * Dipaparkan pada kad muka hadapan, halaman artikel, hasil carian, arkib dan
 * teks perkongsian. Ia BERASINGAN daripada label khusus (`ContentLabelTag`)
 * supaya pembaca sentiasa tahu taraf kandungan sebelum membaca label terperinci.
 *
 * `variant`:
 *  - 'badge'  : lencana berwarna (kad, halaman artikel)
 *  - 'inline' : baris teks ringkas (senarai, perkongsian)
 */
export function ParentDemoLabel({ variant = 'badge', compact = false }: { variant?: 'badge' | 'inline'; compact?: boolean }) {
  return (
    <span className={cx('parent-demo-label', `parent-demo-${variant}`, compact && 'parent-demo-compact')}>
      <span className="parent-demo-mark" aria-hidden="true">!</span>
      {PARENT_DEMO_LABEL}
    </span>
  );
}

/**
 * Label jenis rekod rasmi KRT: REKOD AKTIVITI KRT / REKOD MESYUARAT KRT /
 * ARKIB KOMUNITI. Berasingan daripada label DEMO kerana artikel ini bukan
 * bahan demonstrasi — ia diolah daripada dokumen rasmi.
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

/** Gabungan label untuk kad berita: demo (induk + khusus) atau rekod rasmi. */
export function DemoLabelRow({ article }: { article: Article }) {
  if (!article.demo) {
    if (!article.recordKind) return null;
    return (
      <div className="demo-label-row record-label-row">
        <RecordKindTag kind={article.recordKind} />
        <RecordDateLine article={article} compact />
      </div>
    );
  }
  return (
    <div className="demo-label-row">
      <ParentDemoLabel compact />
      {article.contentLabel && <ContentLabelTag label={article.contentLabel} />}
    </div>
  );
}

/**
 * Label integriti kandungan untuk artikel berasaskan kajian sumber awam.
 * Membezakan bahan kajian daripada laporan wartawan sendiri.
 * Nilai label datang daripada `article.contentLabel` (lihat lib/types.ts).
 */
export function ContentLabelTag({ label }: { label?: string }) {
  if (!label) return null;
  const text =
    label === 'kajian-sumber-awam'
      ? 'BAHAN DEMO — KAJIAN SUMBER AWAM'
      : label === 'rencana-latar'
        ? 'RENCANA LATAR TEMPATAN'
        : label === 'rekod-terdahulu'
          ? 'REKOD BERITA TERDAHULU'
          : '';
  if (!text) return null;
  return <span className={`content-label-tag content-label-${label}`}>{text}</span>;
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
        <div className="label-row"><CategoryLabel slug={article.category} /></div><DemoLabelRow article={article} />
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
        <div className="label-row"><CategoryLabel slug={article.category} /></div><DemoLabelRow article={article} />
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
        <div className="label-row"><CategoryLabel slug={article.category} /></div><DemoLabelRow article={article} />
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
        {article.demo && <ParentDemoLabel variant="inline" compact />}
        {!article.demo && article.recordKind && <RecordKindTag kind={article.recordKind} />}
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
        <div className="label-row"><CategoryLabel slug={article.category} /></div><DemoLabelRow article={article} />
        <h3><Link href={`/berita/${article.slug}`}>{article.title}</Link></h3>
        <p>{article.summary}</p>
        <div className="standard-meta"><span>{formatShortDate(article.publishedAt)}</span><span><Clock size={13} /> {readingTime(article.body)} minit</span></div>
      </div>
    </article>
  );
}
