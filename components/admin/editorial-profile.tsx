'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Save, ShieldCheck } from 'lucide-react';
import { formatEditorialApiError } from '@/lib/editorial/client-errors';

type EditorialProfile = { displayName: string; email: string; role: 'chief_editor' | 'assistant_chief_editor' };

export function EditorialProfileManager({
  initialProfile,
  onProfileChange,
}: {
  initialProfile: EditorialProfile;
  onProfileChange: (profile: EditorialProfile) => void;
}) {
  const [profile, setProfile] = useState(initialProfile);
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const displayNameInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/editorial/profile', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.profile) throw new Error(result.error || 'Profil editorial tidak dapat dimuat.');
        if (!active) return;
        setProfile(result.profile as EditorialProfile);
        setDisplayName(result.profile.displayName);
        onProfileChange(result.profile as EditorialProfile);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Profil editorial tidak dapat dimuat.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [onProfileChange]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submittedDisplayName = displayNameInputRef.current?.value.trim() ?? '';
    if (!submittedDisplayName) {
      setError('Nama paparan wajib diisi.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/editorial/profile', {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ displayName: submittedDisplayName }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Profil tidak dapat disimpan.'));
      if (result.code !== 'SAVED' || !result.profile) throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan simpanan profil.');
      const saved = result.profile as EditorialProfile;
      setProfile(saved); setDisplayName(saved.displayName); onProfileChange(saved);
      setNotice('Profil disimpan ke Supabase Auth.');
    } catch (cause) {
      setError(formatEditorialApiError(0, cause instanceof Error ? cause.message : undefined, 'Profil tidak dapat disimpan.'));
    } finally {
      setBusy(false);
    }
  }

  return <div className="site-content-manager">
    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2>Profil editorial</h2><p>Nama paparan disimpan pada profil akaun Supabase Auth yang sedang disahkan.</p></div><ShieldCheck size={21} /></div>
      {loading && <p role="status">Memuatkan profil…</p>}
      <form className="settings-page" onSubmit={save}>
        <label>Nama paparan<input ref={displayNameInputRef} name="displayName" required minLength={1} maxLength={120} disabled={loading} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
        <label>E-mel akaun (disahkan)<input value={profile.email} readOnly /></label>
        <label>Role editorial<input value={profile.role === 'chief_editor' ? 'Ketua Editor' : 'Penolong Ketua Editor'} readOnly /></label>
        <p className="settings-footnote">Role editor disahkan di server melalui Supabase Auth dan jadual editorial_roles. Ia tidak boleh ditukar daripada profil sendiri; perubahan hierarchy hanya melalui RPC berkuasa pangkalan data.</p>
        {error && <div className="form-inline-error" role="alert">{error}</div>}
        {notice && <div className="form-inline-success" role="status"><CheckCircle2 size={16} />{notice}</div>}
        <button className="button admin-primary-button" disabled={busy || loading} type="submit"><Save size={16} />{busy ? 'Menyimpan…' : 'Simpan profil'}</button>
      </form>
    </section>
  </div>;
}
