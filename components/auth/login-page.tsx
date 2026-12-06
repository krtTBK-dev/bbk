import Link from 'next/link';
import { AlertTriangle, ArrowLeft, ArrowRight, Lock, Mail, ShieldCheck } from 'lucide-react';
import { requestPasswordRecovery, signInAction } from '@/app/auth/actions';

export function LoginPage({ error, recovery, backendReady }: { error?: string; recovery?: string; backendReady: boolean }) {
  const messages: Record<string, string> = {
    invalid: 'E-mel atau kata laluan tidak sah, atau akaun belum disahkan.',
    unauthorized: 'Akaun ini belum mempunyai peranan editorial aktif yang dibenarkan.',
    configuration: 'Backend Supabase belum dikonfigurasi untuk newsroom ini.',
    unavailable: 'Perkhidmatan log masuk tidak tersedia buat sementara. Cuba lagi kemudian.',
    'no-role': 'Akaun ini belum diberikan peranan editorial yang dibenarkan.',
  };
  return <div className="auth-page">
    <aside className="auth-brand"><div className="auth-brand-bg" /><div className="auth-brand-inner">
      <Link href="/" className="auth-logo" aria-label="Kembali ke portal"><img src="/brand/bbk-logo-full-transparent.png" alt="BBK — Media Rasmi KRT Taman Bukit Kepayang" width={1406} height={827} /></Link>
      <div className="auth-brand-copy"><span className="auth-kicker">AKSES EDITORIAL</span><h1>BERITA<br />BUKIT KEPAYANG</h1><p>Ruang kerja editorial dengan pengesahan akaun sebenar dan kawalan akses pangkalan data.</p></div>
      <Link href="/" className="auth-back"><ArrowLeft size={15} /> Kembali ke portal pembaca</Link>
    </div></aside>
    <main className="auth-main"><div className="auth-card">
      <header className="auth-card-head"><span className="auth-eyebrow">AKSES TERHAD</span><h2>Log masuk newsroom</h2><p>Akaun editorial memerlukan jemputan. Pendaftaran awam tidak tersedia.</p></header>
      {error && (backendReady || error !== 'configuration') && <div className="auth-error" role="alert"><AlertTriangle size={16} /><span>{messages[error] ?? 'Permintaan tidak dapat diproses. Cuba semula atau hubungi sokongan.'}</span></div>}
      {!backendReady ? (
        <div className="auth-note info" role="status">Newsroom belum diaktifkan. Log masuk dan pemulihan kata laluan tidak akan dihantar sehingga sambungan Supabase dikonfigurasi.</div>
      ) : <>
        {recovery === 'sent' && <div className="auth-note info" role="status">Jika akaun rasmi wujud, pautan pemulihan akan dihantar ke e-mel berdaftar.</div>}
        <form className="auth-form" action={signInAction}>
          <label className="auth-field"><span className="auth-label">E-mel rasmi</span><span className="auth-input-wrap"><Mail size={16} /><input type="email" name="email" autoComplete="username" required /></span></label>
          <label className="auth-field"><span className="auth-label">Kata laluan</span><span className="auth-input-wrap"><Lock size={16} /><input type="password" name="password" autoComplete="current-password" required /></span></label>
          <button type="submit" className="auth-submit">Log Masuk <ArrowRight size={16} /></button>
        </form>
        <details className="auth-recovery-note"><summary>Lupa kata laluan?</summary><p>Masukkan alamat e-mel jemputan. Jawapan tidak mendedahkan sama ada akaun wujud.</p><form action={requestPasswordRecovery}><label className="auth-field"><span className="auth-label">E-mel akaun</span><input type="email" name="email" autoComplete="email" required /></label><button className="button admin-secondary-button" type="submit">Hantar pautan pemulihan</button></form></details>
      </>}
      <div className="auth-limit"><ShieldCheck size={15} /><div><strong>Tiada pendaftaran awam.</strong><p>Peranan ditentukan di PostgreSQL, bukan daripada borang atau pelayar.</p></div></div>
      <p className="auth-help">Masalah akses? Hubungi <a href="mailto:krtbukitkepayang@gmail.com">krtbukitkepayang@gmail.com</a>.</p>
    </div></main>
  </div>;
}
