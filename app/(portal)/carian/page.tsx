import { Suspense } from 'react';
import type { Metadata } from 'next';
import { NewsBrowser } from '@/components/news-browser';

export const metadata: Metadata = { title: 'Carian Berita', robots: { index: false, follow: false } };

export default function SearchPage() {
  return <Suspense fallback={<div className="page-loading"><span /><p>Menyediakan carian…</p></div>}><NewsBrowser mode="search" /></Suspense>;
}
