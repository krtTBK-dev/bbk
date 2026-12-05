import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ContactLayout } from '@/components/contact-layout';

export const metadata: Metadata = { title: 'Hubungi Editor', description: 'Cadangkan liputan atau hubungi meja editor Berita Bukit Kepayang.' };
export default function ContactPage() { return <Suspense fallback={<div className="page-loading"><span /></div>}><ContactLayout /></Suspense>; }
