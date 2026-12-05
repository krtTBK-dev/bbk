import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ContactLayout } from '@/components/contact-layout';

export const metadata: Metadata = { title: 'Aduan & Kepentingan Awam', robots: { index: false, follow: false } };
export default function ComplaintPage() { return <Suspense fallback={<div className="page-loading"><span /></div>}><ContactLayout type="complaint" /></Suspense>; }
