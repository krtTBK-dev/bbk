import Link from 'next/link';
import { redirect } from 'next/navigation';
import { updatePasswordAction } from '@/app/auth/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) redirect('/login?error=configuration');
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email?.toLowerCase() !== 'krtbukitkepayang@gmail.com') redirect('/login?error=unauthorized');
  const { error } = await searchParams;
  return <main className="auth-main"><section className="auth-card"><span className="auth-eyebrow">PEMULIHAN AKAUN</span><h1>Tetapkan kata laluan baharu</h1><p>Gunakan sekurang-kurangnya 12 aksara.</p>{error && <p role="alert">Kata laluan mesti sama dan sekurang-kurangnya 12 aksara. Jika pautan tamat tempoh, minta pautan baharu.</p>}<form className="auth-form" action={updatePasswordAction}><label className="auth-field"><span className="auth-label">Kata laluan baharu</span><input className="auth-input-wrap" type="password" name="password" autoComplete="new-password" minLength={12} required /></label><label className="auth-field"><span className="auth-label">Ulang kata laluan</span><input className="auth-input-wrap" type="password" name="confirm" autoComplete="new-password" minLength={12} required /></label><button className="auth-submit" type="submit">Simpan kata laluan</button></form><Link href="/login">Kembali ke log masuk</Link></section></main>;
}
