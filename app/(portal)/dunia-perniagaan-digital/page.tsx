import { Suspense } from 'react';
import type { Metadata } from 'next';
import { KedaiView } from '@/components/kedai-view';

export const metadata: Metadata = {
  title: 'Dunia Perniagaan & Digital (e-dagang)',
  description:
    'Hab direktori perniagaan, kehadiran digital dan e-dagang untuk Seremban serta seluruh Negeri Sembilan.',
};
export default function DuniaPerniagaanPage() {
  return (
    <Suspense fallback={<div className="page-loading"><span /></div>}>
      <KedaiView />
    </Suspense>
  );
}
