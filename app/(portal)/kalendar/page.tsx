import type { Metadata } from 'next';
import { CalendarView } from '@/components/calendar/calendar-view';

export const metadata: Metadata = {
  title: 'Kalendar Komuniti BBK',
  description:
    'Kalendar aktiviti komuniti Bukit Kepayang: aktiviti akan datang, rekod yang telah berlangsung, mesyuarat KRT, laporan BBK serta cuti umum Malaysia dan Negeri Sembilan.',
};

export default async function KalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ tarikh?: string }>;
}) {
  const { tarikh } = await searchParams;
  // Hanya terima format ISO yang sah — nilai lain diabaikan, bukan dipaksa.
  const sah = tarikh && /^\d{4}-\d{2}-\d{2}$/.test(tarikh) ? tarikh : undefined;
  return <CalendarView initialIso={sah} />;
}
