import { Suspense } from 'react';
import type { Metadata } from 'next';
import { NewsBrowser } from '@/components/news-browser';

export const metadata: Metadata = { title: 'Laporan Khas', description: 'Liputan mendalam, wawancara dan cerita masyarakat Bukit Kepayang.' };

export default function SpecialReportPage() {
  return <Suspense fallback={<div className="page-loading"><span /><p>Membuka laporan khas…</p></div>}><NewsBrowser mode="special" /></Suspense>;
}
