'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Camera, Film, Images, Play } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { cx, formatDate } from '@/lib/utils';
import { CategoryLabel, ContentLabelTag } from './news-card';

export function GalleryView() {
  const { publishedArticles } = useNewsroom();
  const [filter, setFilter] = useState<'all' | 'photo' | 'video'>('all');
  const photos = useMemo(() => publishedArticles.flatMap((article) => [
    { url: article.heroImage, article, caption: article.title, credit: article.imageCredit },
    ...article.additionalImages.map((url, index) => ({ url, article, caption: `${article.title} — gambar ${index + 2}`, credit: article.imageCredit })),
  ]), [publishedArticles]);
  const videos = publishedArticles.filter((article) => article.videoUrl);

  return (
    <main className="gallery-page">
      <header className="gallery-hero"><div className="container"><span className="eyebrow">MELALUI LENSA WARTAWAN</span><h1>Galeri Foto & Video</h1><p>Detik, wajah dan ruang yang membentuk kehidupan komuniti Bukit Kepayang.</p><div className="gallery-stats"><span><Images size={17} /> {photos.length} foto editorial</span><span><Film size={17} /> {videos.length} pautan video</span></div></div></header>
      <div className="container gallery-content">
        <div className="gallery-filter"><div><button className={cx(filter === 'all' && 'active')} onClick={() => setFilter('all')}>Semua media</button><button className={cx(filter === 'photo' && 'active')} onClick={() => setFilter('photo')}>Foto</button><button className={cx(filter === 'video' && 'active')} onClick={() => setFilter('video')}>Video</button></div><span>Setiap gambar membawa kredit dan pautan laporan asal.</span></div>
        {filter !== 'video' ? <div className="gallery-masonry">{photos.map((photo, index) => (
          <div key={`${photo.article.id}-${photo.url}-${index}`} className="gallery-tile">
            <Link href={`/berita/${photo.article.slug}`} className="gallery-tile-image-link" aria-label={`Baca laporan: ${photo.caption}`}>
              <img src={photo.url} alt={photo.caption} loading="lazy" />
            </Link>
            <div className="gallery-tile-overlay">
              <ContentLabelTag label={photo.article.contentLabel} />
              <CategoryLabel slug={photo.article.category} inverse />
              <h2><Link href={`/berita/${photo.article.slug}`}>{photo.caption}</Link></h2>
              <p>{photo.credit}</p>
              <span>{formatDate(photo.article.publishedAt)}</span>
            </div>
          </div>
        ))}</div> : videos.length > 0 ? <div className="video-grid">{videos.map((article) => <a key={article.id} href={article.videoUrl} target="_blank" rel="noreferrer" className="video-tile"><img src={article.heroImage} alt="" /><span className="video-play"><Play /></span><div><ContentLabelTag label={article.contentLabel} /><CategoryLabel slug={article.category} /><h2>{article.title}</h2><p>Buka pautan video luar</p></div></a>)}</div> : <div className="empty-gallery-page"><Camera size={42} /><h2>Belum ada video diterbitkan.</h2><p>Video akan dipaparkan selepas wartawan memuat naik pautan dan editor meluluskan laporan.</p><button className="button button-primary" onClick={() => setFilter('photo')}>Lihat galeri foto</button></div>}
      </div>
    </main>
  );
}
