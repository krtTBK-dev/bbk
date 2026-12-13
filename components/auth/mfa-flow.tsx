'use client';

import { useEffect, useMemo, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';

type Props = {
  mode: 'enroll' | 'verify';
  nextPath: '/admin' | '/journalist';
};

function safeMessage(value: unknown) {
  return value instanceof Error ? value.message : 'Pengesahan tidak berjaya. Cuba sekali lagi.';
}

export function MfaFlow({ mode, nextPath }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  ), []);
  const [factorId, setFactorId] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError || !userData.user) {
          router.replace('/login');
          return;
        }

        const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
        if (factorsError) throw factorsError;
        const verified = (factors?.totp ?? []).filter((factor) => factor.status === 'verified');

        if (mode === 'enroll') {
          if (verified.length > 0) {
            router.replace(`/mfa/verify?next=${encodeURIComponent(nextPath)}`);
            return;
          }

          // Remove only abandoned, unverified enrolment attempts from this account.
          for (const factor of (factors?.all ?? []).filter((item) => item.factor_type === 'totp' && item.status === 'unverified')) {
            const removed = await supabase.auth.mfa.unenroll({ factorId: factor.id });
            if (removed.error) throw removed.error;
          }

          const enrolled = await supabase.auth.mfa.enroll({
            factorType: 'totp',
            friendlyName: 'BBK Newsroom',
          });
          if (enrolled.error) throw enrolled.error;
          if (!enrolled.data?.id || !enrolled.data.totp?.qr_code || !enrolled.data.totp?.secret) {
            throw new Error('Supabase tidak memulangkan kod QR TOTP yang lengkap.');
          }
          if (!active) return;
          setFactorId(enrolled.data.id);
          setQrCode(enrolled.data.totp.qr_code);
          setSecret(enrolled.data.totp.secret);
        } else {
          if (verified.length === 0) {
            router.replace(`/mfa/setup?next=${encodeURIComponent(nextPath)}`);
            return;
          }
          const factor = verified[0];
          const challenge = await supabase.auth.mfa.challenge({ factorId: factor.id });
          if (challenge.error) throw challenge.error;
          if (!active) return;
          setFactorId(factor.id);
          setChallengeId(challenge.data.id);
        }
      } catch (cause) {
        if (active) setError(safeMessage(cause));
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialize();
    return () => { active = false; };
  }, [mode, nextPath, router, supabase]);

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId || !code.trim()) return;
    setBusy(true);
    setError('');
    try {
      let activeChallengeId = challengeId;
      if (mode === 'enroll' || !activeChallengeId) {
        const challenge = await supabase.auth.mfa.challenge({ factorId });
        if (challenge.error) throw challenge.error;
        activeChallengeId = challenge.data.id;
      }
      const result = await supabase.auth.mfa.verify({
        factorId,
        challengeId: activeChallengeId,
        code: code.replace(/\s/g, ''),
      });
      if (result.error) throw result.error;

      const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      if (assurance.currentLevel !== 'aal2') {
        throw new Error('Kod diterima tetapi sesi belum mencapai tahap keselamatan AAL2. Cuba sahkan semula.');
      }
      router.replace(nextPath);
      router.refresh();
    } catch (cause) {
      setError(safeMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const svgSource = qrCode.startsWith('data:')
    ? qrCode
    : `data:image/svg+xml;utf8,${encodeURIComponent(qrCode)}`;

  return (
    <main className="auth-main">
      <section className="auth-card mfa-card">
        <span className="auth-eyebrow">KESELAMATAN AKAUN BBK</span>
        <div className="mfa-icon"><ShieldCheck size={26} /></div>
        {mode === 'enroll' ? (
          <>
            <h1>Aktifkan pengesahan dua faktor</h1>
            <p>Imbas kod QR menggunakan aplikasi authenticator seperti Google Authenticator, Microsoft Authenticator atau 1Password. BBK memerlukan kata laluan dan kod sementara daripada peranti anda.</p>
          </>
        ) : (
          <>
            <h1>Sahkan log masuk</h1>
            <p>Masukkan kod enam digit yang sedang dipaparkan dalam aplikasi authenticator BBK anda.</p>
          </>
        )}

        {loading && <p role="status">Menyediakan pengesahan selamat…</p>}
        {error && <div className="auth-error" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}

        {!loading && mode === 'enroll' && qrCode && (
          <div className="mfa-enrollment">
            <img className="mfa-qr" src={svgSource} alt="Kod QR untuk mengaktifkan pengesahan dua faktor BBK" />
            <div className="mfa-secret">
              <span>Kunci manual jika QR tidak dapat diimbas</span>
              <code>{secret}</code>
            </div>
          </div>
        )}

        {!loading && (mode === 'verify' || Boolean(qrCode)) && (
          <form className="auth-form" onSubmit={verify}>
            <label className="auth-field">
              <span className="auth-label">Kod pengesah enam digit</span>
              <span className="auth-input-wrap"><KeyRound size={16} />
                <input
                  aria-label="Kod pengesah"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  required
                />
              </span>
            </label>
            <button className="auth-submit" type="submit" disabled={busy || code.length !== 6 || !factorId}>
              {busy ? 'Mengesahkan…' : mode === 'enroll' ? 'Aktifkan & teruskan' : 'Sahkan & teruskan'}
              <CheckCircle2 size={16} />
            </button>
          </form>
        )}

        <div className="auth-limit">
          <ShieldCheck size={15} />
          <div><strong>Kod rahsia tidak dihantar kepada BBK.</strong><p>Jangan kongsi kunci QR atau kod enam digit dengan sesiapa.</p></div>
        </div>
        <p className="auth-help"><a href="/login">Keluar dan kembali ke log masuk</a></p>
      </section>
    </main>
  );
}
