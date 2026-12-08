import { notFound } from 'next/navigation';

export const metadata = { title: 'Newsroom', robots: { index: false, follow: false, nocache: true } };

/** Editorial administration is intentionally absent from the public-only release. */
export default function AdminPage() {
  notFound();
}
