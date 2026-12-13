import Link from 'next/link';
import { redirect } from 'next/navigation';
import { updatePasswordAction } from '@/app/auth/actions';
import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!supabaseConfigured()) redirect('/login?error=configuration');
  let authorized = false;
  let unavailable = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    unavailable = Boolean(error);
    authorized = !error && Boolean(user?.email_confirmed_at);
  } catch {
    unavailable = true;
  }
  if (unavailable) redirect('/login?error=unavailable');
  if (!authorized) redirect('/login?error=unauthorized');
  const { error } = await searchParams;
  const errorMessage = error === 'unavailable'
    ? 'Perkhidmatan tidak tersedia buat sementara. Cuba lagi kemudian.'
    : error === 'update'
      ? 'Kata laluan tidak dapat disimpan. Pautan mungkin tamat tempoh; minta pautan baharu.'
      : error === 'compromised'
        ? 'Kata laluan ini pernah muncul dalam kebocoran data. Pilih kata laluan lain yang unik.'
        : error === 'security-check'
          ? 'Semakan keselamatan kata laluan tidak tersedia. Tiada kata laluan disimpan; cuba lagi kemudian.'
          : error
            ? 'Kata laluan mesti sama dan sekurang-kurangnya 16 aksara.'
            : null;
  return <main className="auth-main"><section className="auth-card"><span className="auth-eyebrow">PEMULIHAN AKAUN</span><h1>Tetapkan kata laluan baharu</h1><p>Gunakan sekurang-kurangnya 16 aksara dan jangan guna semula kata laluan lama.</p>{errorMessage && <p role="alert">{errorMessage}</p>}<form className="auth-form" action={updatePasswordAction}><label className="auth-field"><span className="auth-label">Kata laluan baharu</span><input className="auth-input-wrap" type="password" name="password" autoComplete="new-password" minLength={16} required /></label><label className="auth-field"><span className="auth-label">Ulang kata laluan</span><input className="auth-input-wrap" type="password" name="confirm" autoComplete="new-password" minLength={12} required /></label><button className="auth-submit" type="submit">Simpan kata laluan</button></form><Link href="/login">Kembali ke log masuk</Link></section></main>;
}
