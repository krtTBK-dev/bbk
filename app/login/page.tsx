import type { Metadata } from 'next';
import { LoginPage } from '@/components/auth/login-page';

export const metadata: Metadata = {
  title: 'Log Masuk Newsroom',
  description: 'Akses newsroom Berita Bukit Kepayang untuk Ketua Editor dan wartawan.',
  robots: { index: false, follow: false },
};

export default function LoginRoute() {
  return <LoginPage />;
}
