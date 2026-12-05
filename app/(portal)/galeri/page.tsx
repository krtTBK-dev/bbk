import type { Metadata } from 'next';
import { GalleryView } from '@/components/gallery-view';

export const metadata: Metadata = { title: 'Galeri Foto & Video', description: 'Liputan visual aktiviti dan kehidupan komuniti Bukit Kepayang.' };

export default function GalleryPage() {
  return <GalleryView />;
}
