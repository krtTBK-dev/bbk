'use client';

import { useState } from 'react';
import { SearchCheck, ShieldCheck } from 'lucide-react';

type TrackingResult = {
  complaint: { reference_number: string; subject: string; status: string; created_at: string; updated_at: string };
  communications: Array<{ event_type: string; body: string; status_from: string | null; status_to: string | null; created_at: string }>;
};
const statusLabel: Record<string, string> = { open: 'Diterima', reviewing: 'Sedang disemak', resolved: 'Selesai' };

export function ComplaintTracker() {
  const [referenceNumber, setReferenceNumber] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [result, setResult] = useState<TrackingResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function lookup(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true); setError(''); setResult(null);
    try {
      const response = await fetch('/api/editorial/complaints', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'lookup', referenceNumber, accessCode }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Semakan tidak berjaya.');
      setResult(body as TrackingResult);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Semakan tidak berjaya.');
    } finally { setLoading(false); }
  }

  return (
    <section className="complaint-tracker" aria-labelledby="complaint-track-title">
      <div className="complaint-tracker-heading"><SearchCheck size={22} /><div><h2 id="complaint-track-title">Semak aduan</h2><p>Masukkan nombor rujukan dan kod akses peribadi yang diberikan selepas penghantaran.</p></div></div>
      <form onSubmit={lookup}>
        <label>Nombor rujukan<input value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value.toUpperCase())} autoComplete="off" placeholder="BBK-2026-00000001" required maxLength={17} /></label>
        <label>Kod akses<input value={accessCode} onChange={(e) => setAccessCode(e.target.value)} autoComplete="off" required minLength={40} maxLength={64} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="button button-primary" type="submit" disabled={loading}>{loading ? 'Menyemak…' : 'Semak status'}</button>
      </form>
      {result && <div className="complaint-track-result" role="status">
        <p><ShieldCheck size={17} /> Status: <strong>{statusLabel[result.complaint.status] ?? 'Diterima'}</strong></p>
        <p><strong>{result.complaint.reference_number}</strong> · {result.complaint.subject}</p>
        {result.communications.map((entry, index) => <article key={`${entry.created_at}-${index}`}><small>{new Date(entry.created_at).toLocaleString('ms-MY')}</small><p>{entry.body}</p></article>)}
        {!result.communications.length && <p>Belum ada jawapan editor. Semak semula kemudian menggunakan nombor rujukan dan kod akses yang sama.</p>}
      </div>}
    </section>
  );
}
