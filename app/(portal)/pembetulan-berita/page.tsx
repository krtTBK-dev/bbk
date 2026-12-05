import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ContactLayout } from '@/components/contact-layout';

export const metadata: Metadata = { title: 'Pembetulan Berita', description: 'Prosedur dan permintaan pembetulan fakta Berita Bukit Kepayang.' };
export default function CorrectionPage() { return <Suspense fallback={<div className="page-loading"><span /></div>}><ContactLayout type="correction" /></Suspense>; }
