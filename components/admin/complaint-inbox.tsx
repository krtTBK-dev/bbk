'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Send, ShieldAlert } from 'lucide-react';

type Complaint = { id: string; reference_number: string; name: string; contact: string; subject: string; message: string; status: 'open' | 'reviewing' | 'resolved'; created_at: string; updated_at: string };
type Communication = { id: string; complaint_id: string; event_type: string; visibility: string; body: string; status_from: string | null; status_to: string | null; actor_role: string; created_at: string };
const statusNames: Record<Complaint['status'], string> = { open: 'Baharu', reviewing: 'Sedang disemak', resolved: 'Selesai' };
const eventNames: Record<string, string> = { public_reply: 'Jawapan kepada pengadu', internal_note: 'Nota dalaman', status_change: 'Perubahan status' };

export function ComplaintInbox({ onCountChange }: { onCountChange: (count: number) => void }) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [newCount, setNewCount] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [eventType, setEventType] = useState<'public_reply' | 'internal_note' | 'status_change'>('public_reply');
  const [status, setStatus] = useState<Complaint['status']>('open');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const selected = complaints.find((item) => item.id === selectedId) ?? null;
  useEffect(() => { onCountChange(newCount); }, [newCount, onCountChange]);

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetch('/api/editorial/complaints', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Peti aduan tidak dapat dimuatkan.');
      const rows = body.complaints ?? [];
      setComplaints(rows);
      setCommunications(body.communications ?? []);
      setNewCount(typeof body.newCount === 'number' ? body.newCount : 0);
      if (!selectedId && rows[0]) {
        setSelectedId(rows[0].id);
        setStatus(rows[0].status);
      }
      setError('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Peti aduan tidak dapat dimuatkan.');
    } finally { if (!quiet) setLoading(false); }
  }, [selectedId]);

  useEffect(() => {
    // Network hydration is an intentional external synchronization on module entry.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const timer = window.setInterval(() => void refresh(true), 45_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setSaving(true); setError('');
    const bodyText = message.trim() || (eventType === 'status_change' ? `Status dikemas kini kepada ${statusNames[status]}.` : '');
    try {
      const response = await fetch('/api/editorial/complaints', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'manage', complaintId: selected.id, eventType, status, message: bodyText }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Perubahan tidak dapat disimpan.');
      setMessage('');
      await refresh(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Perubahan tidak dapat disimpan.');
    } finally { setSaving(false); }
  }

  return (
    <section className="complaint-inbox" aria-label="Peti aduan editorial">
      <header className="complaint-inbox-head"><div><span className="eyebrow">SALURAN PENDUDUK</span><h2>Aduan & maklum balas <b className="count-badge">{newCount} baharu</b></h2><p>Rekod sulit disimpan dalam Supabase. Peti masuk menyegarkan secara automatik setiap 45 saat.</p></div><button className="button button-secondary" onClick={() => void refresh()} disabled={loading}><RefreshCw size={16} /> Segar semula</button></header>
      {error && <p className="admin-storage-error" role="alert"><ShieldAlert size={17} />{error}</p>}
      <div className="complaint-inbox-grid">
        <nav className="complaint-list" aria-label="Senarai aduan">
          {complaints.map((item) => <button type="button" key={item.id} className={selectedId === item.id ? 'selected' : ''} onClick={() => { setSelectedId(item.id); setStatus(item.status); }}>
            <span><strong>{item.subject}</strong><em>{item.reference_number} · {statusNames[item.status]}</em></span><small>{new Date(item.created_at).toLocaleDateString('ms-MY')}</small>
          </button>)}
          {!complaints.length && <p className="admin-empty-small">{loading ? 'Memuatkan aduan…' : 'Belum ada aduan.'}</p>}
        </nav>
        <div className="complaint-detail">
          {!selected ? <p>Pilih aduan untuk membaca dan menjawab.</p> : <>
            <header><span className="eyebrow">{selected.reference_number} · {statusNames[selected.status]}</span><h3>{selected.subject}</h3><p>Daripada {selected.name} · {selected.contact} · {new Date(selected.created_at).toLocaleString('ms-MY')}</p></header>
            <blockquote>{selected.message}</blockquote>
            <section className="complaint-history"><h4>Rekod komunikasi</h4>
              {communications.filter((item) => item.complaint_id === selected.id).map((entry) => <article key={entry.id} className={entry.visibility === 'internal' ? 'internal' : 'public'}><header><strong>{eventNames[entry.event_type] ?? 'Rekod'}</strong><small>{entry.actor_role === 'chief_editor' ? 'Ketua Editor' : 'Penolong Ketua Editor'} · {new Date(entry.created_at).toLocaleString('ms-MY')}</small></header><p>{entry.body}</p></article>)}
              {!communications.some((item) => item.complaint_id === selected.id) && <p>Belum ada rekod tindakan editor.</p>}
            </section>
            <form className="complaint-action-form" onSubmit={save}>
              <h4>Tindakan editor</h4>
              <div className="form-two-columns"><label>Jenis rekod<select value={eventType} onChange={(event) => setEventType(event.target.value as typeof eventType)}><option value="public_reply">Jawapan kepada pengadu</option><option value="internal_note">Nota dalaman (tidak dipaparkan kepada awam)</option><option value="status_change">Perubahan status sahaja</option></select></label><label>Status<select value={status} onChange={(event) => setStatus(event.target.value as Complaint['status'])}><option value="open">Baharu</option><option value="reviewing">Sedang disemak</option><option value="resolved">Selesai</option></select></label></div>
              {eventType !== 'status_change' && <label>{eventType === 'public_reply' ? 'Jawapan kepada pengadu' : 'Nota dalaman'}<textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={4000} required rows={5} /></label>}
              <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Menyimpan…' : <><Send size={16} /> Simpan tindakan</>}</button>
            </form>
          </>}
        </div>
      </div>
    </section>
  );
}
