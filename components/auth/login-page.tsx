'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Eye, EyeOff, Info, Lock, Mail, ShieldCheck,
} from 'lucide-react';
import {
  bolehMasuk, findUser, readSession, readUserStore, tambahAudit, writeSession, writeUserStore,
} from '@/lib/auth/store';
import { AUTH_LIMITS, ROLE_MODULES } from '@/lib/auth/access';
import { ROLE_LABEL } from '@/lib/auth/types';

export function LoginPage() {
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Jika sudah ada sesi pratonton, beritahu pengguna (jangan auto-masuk).
  useEffect(() => {
    const s = readSession();
    if (s) {
      setInfo(`Sesi pratonton aktif sebagai ${s.name || s.role} (${ROLE_LABEL[s.role]}). Log masuk semula akan menggantikannya.`);
    }
  }, []);

  /**
   * LOG MASUK — PRATONTON UI
   * -----------------------
   * Kata laluan TIDAK disemak dan TIDAK disimpan. Ia hanya digunakan untuk
   * memastikan semua medan diisi sebelum aliran diteruskan. Peranan dibaca
   * daripada REKOD AKAUN, bukan daripada pilihan pengguna.
   */
  function hantar(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!identity.trim()) { setError('Sila masukkan e-mel atau ID pengguna.'); return; }
    if (!password) { setError('Sila masukkan kata laluan.'); return; }
    if (password.length < 6) { setError('Kata laluan mesti sekurang-kurangnya 6 aksara.'); return; }

    const store = readUserStore();
    const akaun = findUser(store, identity);

    if (!akaun) {
      setError('Tiada akaun dengan e-mel atau ID pengguna itu dalam demo ini. Akaun hanya boleh dicipta oleh Ketua Editor.');
      return;
    }
    if (!bolehMasuk(akaun.status)) {
      setError(`Akaun ${akaun.status === 'digantung' ? 'digantung' : 'tidak aktif'}. Hubungi Ketua Editor untuk mengaktifkan semula.`);
      return;
    }

    // Rekod audit (pratonton) — dilakukan oleh pelayar, bukan pelayan.
    tambahAudit(store, 'log-masuk-pratonton', { id: akaun.id, name: akaun.fullName },
      { id: akaun.id, name: akaun.fullName }, 'Log masuk melalui halaman /login (pratonton)');
    writeUserStore(store);

    writeSession({
      userId: akaun.id,
      role: akaun.role,
      name: akaun.fullName,
      signedInAt: new Date().toISOString(),
      remember,
    });

    // Ketua Editor dan wartawan kedua-duanya masuk ke newsroom; modul yang
    // dibenarkan ditentukan oleh peranan dalam `ROLE_MODULES`.
    window.location.href = '/admin';
  }

  const modulEditor = ROLE_MODULES['ketua-editor'].length;
  const modulWartawan = ROLE_MODULES.wartawan.length;

  return (
    <div className="auth-page">
      {/* ---------------- Panel jenama ---------------- */}
      <aside className="auth-brand">
        <div className="auth-brand-bg" aria-hidden="true" />
        <div className="auth-brand-inner">
          <Link href="/" className="auth-logo" aria-label="Berita Bukit Kepayang — laman utama">
            <img src="/brand/bbk-logo-merah-transparent.png" alt="BBK — Media Rasmi KRT Taman Bukit Kepayang" width={1456} height={870} />
          </Link>

          <div className="auth-brand-copy">
            <span className="auth-kicker">Newsroom Access</span>
            <h1>BERITA<br />BUKIT KEPAYANG</h1>
            <p>
              Ruang kerja editorial untuk merancang liputan, menyemak laporan dan menjaga
              standard penerbitan komuniti.
            </p>
          </div>

          <ul className="auth-role-summary">
            <li>
              <strong>Ketua Editor</strong>
              <span>{modulEditor} modul newsroom</span>
            </li>
            <li>
              <strong>Wartawan</strong>
              <span>{modulWartawan} modul liputan</span>
            </li>
          </ul>

          <Link href="/" className="auth-back">
            <ArrowLeft size={15} /> Kembali ke portal pembaca
          </Link>
        </div>
      </aside>

      {/* ---------------- Borang ---------------- */}
      <main className="auth-main">
        <div className="auth-card">
          <header className="auth-card-head">
            <span className="auth-eyebrow">NEWSROOM ACCESS</span>
            <h2>Log masuk newsroom</h2>
            <p>Akaun hanya dicipta oleh Ketua Editor. Tiada pendaftaran awam.</p>
          </header>

          {info && (
            <div className="auth-note info" role="status">
              <Info size={15} /> <span>{info}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={hantar} noValidate>
            <label className="auth-field">
              <span className="auth-label">E-mel atau ID pengguna</span>
              <span className="auth-input-wrap">
                <Mail size={16} aria-hidden="true" />
                <input
                  type="text"
                  autoComplete="username"
                  value={identity}
                  onChange={(e) => { setIdentity(e.target.value); setError(''); }}
                  placeholder="cth. ketuaeditor"
                  aria-invalid={Boolean(error)}
                />
              </span>
            </label>

            <label className="auth-field">
              <span className="auth-label">Kata laluan</span>
              <span className="auth-input-wrap">
                <Lock size={16} aria-hidden="true" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(''); }}
                  placeholder="Sekurang-kurangnya 6 aksara"
                  aria-invalid={Boolean(error)}
                />
                <button
                  type="button"
                  className="auth-eye"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan kata laluan' : 'Tunjuk kata laluan'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>

            <label className="auth-remember">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <span>Ingat sesi pada peranti ini</span>
              <small>Elemen UI prototaip — tidak melanjutkan sesi sebenar.</small>
            </label>

            {error && (
              <div className="auth-error" role="alert">
                <AlertTriangle size={16} /> <span>{error}</span>
              </div>
            )}

            {/* Butang TIDAK pernah dilumpuhkan: jika skrip lambat dimuatkan,
                pengguna masih boleh menekan dan menerima mesej ralat yang jelas
                daripada pengesahan borang. */}
            <button type="submit" className="auth-submit">
              Log Masuk <ArrowRight size={16} />
            </button>
          </form>

          <div className="auth-limit">
            <ShieldCheck size={15} />
            <div>
              <strong>Pratonton UI — bukan pengesahan identiti.</strong>
              <p>{AUTH_LIMITS.ringkas}</p>
            </div>
          </div>

          <p className="auth-help">
            Lupa akses? Hubungi Ketua Editor di{' '}
            <a href="mailto:krtbukitkepayang@gmail.com">krtbukitkepayang@gmail.com</a>.
          </p>
        </div>

        {/* Bantuan prototaip: akaun demo yang wujud. Kata laluan TIDAK dipaparkan. */}
        <details className="auth-demo">
          <summary>Akaun demo yang tersedia</summary>
          <ul>
            <li><b>Ketua Editor</b> — ID: <code>ketuaeditor</code></li>
            <li><b>Wartawan</b> — dicipta oleh Ketua Editor dalam Pengurusan Pengguna</li>
          </ul>
          <p>
            Masukkan mana-mana kata laluan 6 aksara atau lebih. Ia <b>tidak disemak dan tidak disimpan</b> —
            ini pratonton aliran UI sahaja.
          </p>
        </details>
      </main>
    </div>
  );
}
