import { notFound } from 'next/navigation';

/** Authentication is not part of the public-only portal release. */
export default function LoginPage() {
  notFound();
}
