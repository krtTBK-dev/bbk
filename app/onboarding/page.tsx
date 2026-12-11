'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const genders = [
  ['female', 'Perempuan'], ['male', 'Lelaki'], ['non_binary', 'Bukan binari'],
  ['self_described', 'Pilihan sendiri'], ['prefer_not_to_say', 'Tidak mahu menyatakan'],
] as const;

export default function EditorialOnboardingPage() {
  const router = useRouter();
  const [invitationId, setInvitationId] = useState('');
  const [gender, setGender] = useState('prefer_not_to_say');
  const [genderDetail, setGenderDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/editorial/onboarding', { cache: 'no-store' }).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Jemputan tidak dapat disahkan.');
      if (active) setInvitationId(data.invitationId);
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Sesi jemputan tidak tersedia.'); });
    return () => { active = false; };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    const response = await fetch('/api/editorial/onboarding', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invitationId, fullName: String(form.get('fullName') ?? ''), age: Number(form.get('age')),
        gender, genderDetail: gender === 'self_described' ? genderDetail : null,
        phone: String(form.get('phone') ?? ''),
      }),
    }).catch(() => null);
    const data = await response?.json().catch(() => ({})) ?? {};
    setBusy(false);
    if (!response?.ok) { setError(data.error || 'Onboarding gagal disahkan.'); return; }
    router.replace(data.result?.role === 'journalist' ? '/journalist?onboarding=pending' : '/admin');
  }

  return <main className="editorial-onboarding-page">
    <section className="editorial-onboarding-card">
      <span className="eyebrow">BBK EDITORIAL</span><h1>Lengkapkan profil jemputan</h1>
      <p>Role ditentukan oleh jemputan yang disahkan di pangkalan data, bukan borang ini. E-mel anda mesti telah disahkan melalui pautan Auth.</p>
      {error && <p role="alert" className="form-inline-error">{error}</p>}
      <form onSubmit={submit}>
        <label>Nama penuh<input name="fullName" required maxLength={120} autoComplete="name" /></label>
        <label>Umur<input name="age" type="number" min={1} max={120} required /></label>
        <label>Jantina<select value={gender} onChange={(event) => setGender(event.target.value)}>{genders.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {gender === 'self_described' && <label>Penerangan ringkas<input value={genderDetail} onChange={(event) => setGenderDetail(event.target.value)} required maxLength={60} /></label>}
        <label>Telefon dalam format antarabangsa<input name="phone" type="tel" placeholder="+60123456789" pattern="\+[1-9][0-9]{7,14}" required autoComplete="tel" /></label>
        <button className="button admin-primary-button" type="submit" disabled={busy || !invitationId}>{busy ? 'Mengesahkan…' : 'Hantar profil'}</button>
      </form>
      <Link href="/login">Kembali ke log masuk</Link>
    </section>
  </main>;
}
