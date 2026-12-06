'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw, UserPlus, UsersRound } from 'lucide-react';

type TeamRole = { user_id: string; role: string; status: string; granted_at: string };
type Profile = { user_id: string; full_name: string };
type Invite = { id: string; email: string; target_role: string; status: string; created_at: string; expires_at: string };
type TeamData = { roles: TeamRole[]; profiles: Profile[]; invitations: Invite[] };

async function teamAction(body: Record<string, unknown>) {
  const response = await fetch('/api/editorial/team', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Permintaan ditolak oleh backend.');
  return data;
}

export function EditorialTeamManager({ role }: { role: 'chief_editor' | 'assistant_chief_editor' }) {
  const router = useRouter();
  const [data, setData] = useState<TeamData>({ roles: [], profiles: [], invitations: [] });
  const [email, setEmail] = useState('');
  const [targetRole, setTargetRole] = useState<'journalist' | 'assistant_chief_editor'>('journalist');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    const response = await fetch('/api/editorial/team', { cache: 'no-store' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Tidak dapat memuat senarai akaun.');
    setData(result as TeamData);
  }, []);
  useEffect(() => {
    let active = true;
    fetch('/api/editorial/team', { cache: 'no-store' }).then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Tidak dapat memuat senarai akaun.');
      if (active) setData(result as TeamData);
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Backend tidak tersedia.'); });
    return () => { active = false; };
  }, []);

  async function perform(label: string, action: () => Promise<unknown>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); await refresh(); setNotice(label); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Backend tidak mengesahkan tindakan.'); }
    finally { setBusy(false); }
  }

  async function resignChief(note: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await teamAction({ action: 'resign_chief', note });
      setNotice('Succession berjaya. Sesi Ketua Editor lama telah kehilangan akses; alihkan ke log masuk.');
      router.replace('/login?error=unauthorized');
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Backend tidak mengesahkan succession.'); }
    finally { setBusy(false); }
  }

  function profileName(userId: string) { return data.profiles.find((item) => item.user_id === userId)?.full_name || userId; }
  function roleLabel(value: string) {
    return value === 'chief_editor' ? 'Ketua Editor' : value === 'assistant_chief_editor' ? 'Penolong Ketua Editor' : 'Wartawan';
  }

  return <div className="admin-module-stack">
    <section className="admin-panel">
      <div className="admin-panel-head"><div><h2><UsersRound size={18} /> Pasukan editorial</h2><p>Perubahan akaun dihantar kepada RPC pangkalan data; kawalan kuasa tidak bergantung pada UI.</p></div><button className="button admin-secondary-button" type="button" disabled={busy} onClick={() => void refresh()}><RefreshCw size={15} /> Muat semula</button></div>
      {error && <p className="form-inline-error" role="alert">{error}</p>}{notice && <p className="form-inline-success" role="status">{notice}</p>}
      <form className="team-invite-form" onSubmit={(event) => { event.preventDefault(); void perform('Jemputan disimpan dalam outbox. Penghantaran e-mel belum aktif sehingga worker dikonfigurasi.', async () => { await teamAction({ action: 'invite', targetRole, email }); setEmail(''); }); }}>
        <label>E-mel jemputan<input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@example.com" /></label>
        <label>Role jemputan<select value={targetRole} onChange={(event) => setTargetRole(event.target.value as typeof targetRole)}><option value="journalist">Wartawan</option>{role === 'chief_editor' && <option value="assistant_chief_editor">Penolong Ketua Editor</option>}</select></label>
        <button className="button admin-primary-button" type="submit" disabled={busy}><UserPlus size={15} />{busy ? 'Memproses…' : 'Tambah ahli'}</button>
      </form>
      <div className="admin-panel-list team-member-list">{data.roles.map((member) => <article className="team-member-row" key={member.user_id}>
        <div><strong>{profileName(member.user_id)}</strong><p>{roleLabel(member.role)} · {member.status}</p></div>
        <div className="team-member-actions">
          {member.role === 'journalist' && member.status === 'pending_approval' && <>
            <button className="button review-approve-button" disabled={busy} onClick={() => void perform('Wartawan diluluskan.', () => teamAction({ action: 'approve_journalist', userId: member.user_id }))}>Luluskan</button>
            <button className="button review-reject-button" disabled={busy} onClick={() => { const note = window.prompt('Sebab penolakan permohonan wartawan?'); if (note?.trim() && window.confirm('Tolak permohonan ini? Slot akan dibuka semula dan sesi Auth akan dinyahaktifkan.')) void perform('Permohonan wartawan ditolak; tindakan direkodkan.', () => teamAction({ action: 'reject_journalist', userId: member.user_id, note })); }}>Tolak</button>
          </>}
          {member.role === 'journalist' && member.status === 'active' && <><button className="button admin-secondary-button" disabled={busy} onClick={() => { const note = window.prompt('Sebab penggantungan?'); if (note?.trim()) void perform('Akaun wartawan digantung.', () => teamAction({ action: 'suspend_journalist', userId: member.user_id, note })); }}>Gantung</button><button className="button review-reject-button" disabled={busy} onClick={() => { const note = window.prompt('Sebab penamatan?'); if (note?.trim()) void perform('Akaun wartawan ditamatkan.', () => teamAction({ action: 'terminate_journalist', userId: member.user_id, note })); }}>Tamatkan</button></>}
          {member.role === 'journalist' && member.status === 'suspended' && <><button className="button admin-secondary-button" disabled={busy} onClick={() => { const note = window.prompt('Sebab pengaktifan semula?'); if (note?.trim()) void perform('Akaun wartawan diaktifkan semula jika slot tersedia.', () => teamAction({ action: 'reactivate_journalist', userId: member.user_id, note })); }}>Aktifkan semula</button><button className="button review-reject-button" disabled={busy} onClick={() => { const note = window.prompt('Sebab penamatan?'); if (note?.trim()) void perform('Akaun wartawan ditamatkan.', () => teamAction({ action: 'terminate_journalist', userId: member.user_id, note })); }}>Tamatkan</button></>}
          {member.role === 'assistant_chief_editor' && ['active','suspended'].includes(member.status) && role === 'chief_editor' && <>
            <button className="button admin-secondary-button" disabled={busy} onClick={() => { const note = window.prompt(member.status === 'active' ? 'Sebab penggantungan Penolong Ketua?' : 'Sebab pengaktifan semula?'); if (note?.trim()) void perform(member.status === 'active' ? 'Penolong Ketua digantung.' : 'Penolong Ketua diaktifkan semula.', () => teamAction({ action: member.status === 'active' ? 'suspend_assistant' : 'reactivate_assistant', userId: member.user_id, note })); }}>{member.status === 'active' ? 'Gantung Assistant' : 'Aktifkan Assistant'}</button>
            <button className="button review-reject-button" disabled={busy} onClick={() => { const note = window.prompt('Sebab penamatan Penolong Ketua?'); if (note?.trim()) void perform('Akaun Penolong Ketua ditamatkan.', () => teamAction({ action: 'dismiss_assistant', userId: member.user_id, note })); }}>Tamatkan Assistant</button>
          </>}
        </div>
      </article>)}{!data.roles.length && <p className="admin-empty-small">Tiada role editorial dimuatkan.</p>}</div>
    </section>
    <section className="admin-panel"><div className="admin-panel-head"><div><h2>Jemputan</h2><p>Pautan Auth sebenar dihantar oleh worker outbox selepas worker dikonfigurasi.</p></div></div>
      <div className="admin-panel-list">{data.invitations.map((invite) => <article className="team-member-row" key={invite.id}><div><strong>{invite.email}</strong><p>{roleLabel(invite.target_role)} · {invite.status} · tamat {new Date(invite.expires_at).toLocaleDateString('ms-MY')}</p></div></article>)}{!data.invitations.length && <p className="admin-empty-small">Tiada jemputan.</p>}</div>
    </section>
    {role === 'chief_editor' && <section className="admin-panel"><div className="admin-panel-head"><div><h2>Succession Ketua Editor</h2><p>Peletakan jawatan mempromosikan Assistant secara atomik. Tindakan tidak boleh dibatalkan dari UI.</p></div></div><button className="button review-reject-button" disabled={busy} onClick={() => { const note = window.prompt('Sebab rasmi peletakan jawatan?'); if (note?.trim() && window.confirm('Teruskan succession Ketua Editor? Akses DB anda ditarik balik serta-merta dan Auth ban dijadualkan melalui outbox.')) void resignChief(note); }}>Letak jawatan dan promosikan Assistant</button></section>}
  </div>;
}
