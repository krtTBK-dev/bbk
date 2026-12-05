import type { Metadata } from 'next';
import { AdminShell } from '@/components/admin/admin-shell';

export const metadata: Metadata = { title: 'Newsroom', robots: { index: false, follow: false, nocache: true } };

export default function AdminPage() { return <AdminShell />; }
