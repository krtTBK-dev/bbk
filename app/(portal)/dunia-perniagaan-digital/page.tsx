import { Suspense } from 'react';
import type { Metadata } from 'next';
import { KedaiView } from '@/components/kedai-view';

export const metadata: Metadata = {
  title: 'Dunia Perniagaan & Digital (e-dagang)',
  description:
    'Direktori perniagaan, e-dagang dan kehadiran digital perniagaan tempatan Bukit Kepayang yang disahkan.',
};
export default function DuniaPerniagaanPage() {
  return (
    <Suspense fallback={<div className="page-loading"><span /></div>}>
      <KedaiView />
    </Suspense>
  );
}
