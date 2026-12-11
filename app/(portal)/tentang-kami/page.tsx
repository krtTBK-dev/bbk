import type { Metadata } from 'next';
import { AboutView } from '@/components/about-view';

export const metadata: Metadata = { title: 'Tentang Kami', description: 'Mandat, pasukan editorial dan lapan biro liputan Buletin Bukit Kepayang.' };

export default function AboutPage() { return <AboutView />; }
