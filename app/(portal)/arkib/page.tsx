import { Suspense } from 'react';
import type { Metadata } from 'next';
import { NewsBrowser } from '@/components/news-browser';

export const metadata: Metadata = { title: 'Arkib Berita', description: 'Arkib laporan Berita Bukit Kepayang mengikut kategori dan tarikh.' };

export default function ArchivePage() {
  return <Suspense fallback={<div className="page-loading"><span /><p>Membuka arkib…</p></div>}><NewsBrowser /></Suspense>;
}
