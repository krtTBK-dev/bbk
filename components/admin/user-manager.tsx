'use client';

/**
 * PENGURUSAN PENGGUNA (Pusingan 52)
 * =================================
 * Ketua Editor sahaja. Prototaip UI — lihat `lib/auth/access.ts` (AUTH_LIMITS)
 * untuk had keselamatan yang BELUM dilaksanakan.
 *
 * PERATURAN YANG DIPATUHI:
 *  • Tiada kata laluan diminta, disimpan atau dipaparkan.
 *  • Borang tambah hanya boleh mencipta peranan WARTAWAN — tiada Ketua Editor kedua.
 *  • Membuang akaun TIDAK memadam artikel, laporan, gambar atau rekod editorial.
 *    Penulis asal kekal pada setiap artikel; nyahaktif diutamakan.
 *  • Setiap tindakan direkodkan dalam jejak audit (siapa, bila, apa).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronDown, History, ImagePlus, Mail, Phone, Plus,
  Search, ShieldCheck, Trash2, UserCheck, UserMinus, UserPlus, X,
} from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { processImage } from '@/lib/image-processing';
import {
  allUsers, newUserId, readUserStore, tambahAudit, writeUserStore,
} from '@/lib/auth/store';
import { AUTH_LIMITS } from '@/lib/auth/access';
import {
  AUDIT_LABEL, ROLE_LABEL, STATUS_LABEL, type AuditEntry, type UserProfile,
  type UserStatus, type UserStore,
} from '@/lib/auth/types';

const STATUS_ORDER: UserStatus[] = ['aktif', 'tidak-aktif', 'digantung'];

const tarikh = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ms-MY', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' }).format(d);
};
const masa = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('ms-MY', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kuala_Lumpur',
  }).format(d);
};

interface FormState {
  fullName: string;
  email: string;
  username: string;
  phone: string;
  title: string;
  status: UserStatus;
  avatarUrl: string;
  internalNote: string;
}

const emptyForm = (): FormState => ({
  fullName: '', email: '', username: '', phone: '', title: '', status: 'aktif', avatarUrl: '', internalNote: '',
});

export function UserManager() {
  const newsroom = useNewsroom();
  const { reporters, articles, assignments, messages, addReporter, removeReporter, updateReporter, settings } = newsroom;

  const [store, setStore] = useState<UserStore | null>(null);
  const [tab, setTab] = useState<'akaun' | 'audit'>('akaun');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | UserStatus>('semua');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');
  const [aksi, setAksi] = useState<{ kind: 'buang' | 'nyahaktif' | 'aktifkan' | 'gantung'; user: UserProfile } | null>(null);

  const muat = useCallback(() => setStore(readUserStore()), []);
  useEffect(() => { muat(); }, [muat]);

  /** Penyegerakan: akaun wartawan ↔ senarai wartawan newsroom (seed lama). */
  useEffect(() => {
    if (!store) return;
    /* 1. Wartawan newsroom yang belum ada akaun → dapatkan akaun automatik
          supaya setiap wartawan sedia ada boleh diurus di sini. */
    const belum = reporters.filter((r) => !store.reporters.some((u) => u.newsroomReporterId === r.id || u.id === r.accountId));
    if (belum.length === 0) return;
    const next = readUserStore();
    const t = new Date().toISOString();
    for (const r of belum) {
      const id = r.accountId ?? newUserId();
      next.reporters.push({
        id, fullName: r.name, email: r.email || `${r.id}@bbk.demo`, username: r.id,
        role: 'wartawan', status: r.active ? 'aktif' : 'tidak-aktif',
        createdAt: r.createdAt ?? t, updatedAt: t, newsroomReporterId: r.id,
        title: r.position, phone: r.phone, avatarUrl: r.avatarUrl,
      });
      updateReporter(r.id, { accountId: id, createdAt: r.createdAt ?? t, status: r.active ? 'aktif' : 'tidak-aktif' });
    }
    writeUserStore(next);
    setStore(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, reporters]);

  const users = useMemo(() => (store ? allUsers(store) : []), [store]);

  const bilArtikel = useCallback((u: UserProfile) => {
    const rid = u.newsroomReporterId;
    if (!rid) return 0;
    return articles.filter((a) => a.reporterId === rid).length;
  }, [articles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'semua' && u.status !== statusFilter) return false;
      if (!q) return true;
      return [u.fullName, u.email, u.username, u.title ?? '', u.phone ?? ''].some((v) => v.toLowerCase().includes(q));
    });
  }, [users, query, statusFilter]);

  const kira = {
    semua: users.length,
    aktif: users.filter((u) => u.status === 'aktif').length,
    'tidak-aktif': users.filter((u) => u.status === 'tidak-aktif').length,
    digantung: users.filter((u) => u.status === 'digantung').length,
  };

  const actor = { id: 'user-ketua-editor', name: store?.chief.fullName ?? settings.editorName };

  function simpan(mutate: (s: UserStore) => void, mesej: string) {
    const next = readUserStore();
    mutate(next);
    writeUserStore(next);
    setStore(next);
    setToast(mesej);
    window.setTimeout(() => setToast(''), 4200);
  }

  /* ------------------------------ BORANG ------------------------------ */

  function bukaTambah() {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setFormOpen(true);
  }

  function bukaSunting(u: UserProfile) {
    setEditing(u);
    setForm({
      fullName: u.fullName, email: u.email, username: u.username, phone: u.phone ?? '',
      title: u.title ?? '', status: u.status, avatarUrl: u.avatarUrl ?? '', internalNote: u.internalNote ?? '',
    });
    setFormError('');
    setFormOpen(true);
  }

  async function pilihAvatar(file: File | undefined) {
    if (!file) return;
    try {
      const hasil = await processImage(file, 320, true);
      setForm((f) => ({ ...f, avatarUrl: hasil.dataUrl }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Imej tidak dapat diproses.');
    }
  }

  function hantarBorang(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const nama = form.fullName.trim();
    const emel = form.email.trim().toLowerCase();
    const id = form.username.trim();

    if (!nama) return setFormError('Nama penuh diperlukan.');
    if (!emel || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emel)) return setFormError('Masukkan e-mel yang sah.');
    if (!id) return setFormError('ID pengguna diperlukan.');
    if (!/^[a-z0-9._-]{3,}$/i.test(id)) return setFormError('ID pengguna: minimum 3 aksara, hanya huruf, nombor, titik, sengkang atau garis bawah.');

    const lain = users.filter((u) => u.id !== editing?.id);
    if (lain.some((u) => u.email.toLowerCase() === emel)) return setFormError('E-mel ini sudah digunakan oleh akaun lain.');
    if (lain.some((u) => u.username.toLowerCase() === id.toLowerCase())) return setFormError('ID pengguna ini sudah digunakan.');

    const t = new Date().toISOString();

    if (editing) {
      const sebelum = editing;
      const perubahan: string[] = [];
      if (sebelum.fullName !== nama) perubahan.push(`Nama: ${sebelum.fullName} → ${nama}`);
      if (sebelum.email !== emel) perubahan.push(`E-mel: ${sebelum.email} → ${emel}`);
      if (sebelum.username !== id) perubahan.push(`ID: ${sebelum.username} → ${id}`);
      if (sebelum.status !== form.status) perubahan.push(`Status: ${STATUS_LABEL[sebelum.status]} → ${STATUS_LABEL[form.status]}`);
      if ((sebelum.title ?? '') !== form.title.trim()) perubahan.push('Jawatan dikemas kini');
      if ((sebelum.phone ?? '') !== form.phone.trim()) perubahan.push('Telefon dikemas kini');
      if ((sebelum.avatarUrl ?? '') !== form.avatarUrl) perubahan.push('Gambar profil dikemas kini');

      simpan((s) => {
        s.reporters = s.reporters.map((u) => u.id === sebelum.id
          ? {
            ...u, fullName: nama, email: emel, username: id, phone: form.phone.trim() || undefined,
            title: form.title.trim() || undefined, status: form.status,
            avatarUrl: form.avatarUrl || undefined, internalNote: form.internalNote.trim() || undefined,
            updatedAt: t,
          }
          : u);
        tambahAudit(s, 'sunting-pengguna', actor, { id: sebelum.id, name: nama },
          perubahan.length ? perubahan.join(' · ') : 'Butiran akaun disimpan tanpa perubahan nilai.');
      }, 'Akaun wartawan dikemas kini.');

      if (sebelum.newsroomReporterId) {
        updateReporter(sebelum.newsroomReporterId, {
          name: nama, email: emel, phone: form.phone.trim() || undefined,
          position: form.title.trim() || undefined, avatarUrl: form.avatarUrl || undefined,
          status: form.status, active: form.status === 'aktif', accountId: sebelum.id,
        });
      }
      setFormOpen(false);
      return;
    }

    /* ---- Tambah baharu: peranan DIKUNCI kepada wartawan ---- */
    const baharuId = newUserId();
    const reporterId = `reporter-${baharuId.replace('user-', '')}`;

    simpan((s) => {
      s.reporters.push({
        id: baharuId, fullName: nama, email: emel, username: id, phone: form.phone.trim() || undefined,
        title: form.title.trim() || 'Wartawan', status: form.status, role: 'wartawan',
        avatarUrl: form.avatarUrl || undefined, internalNote: form.internalNote.trim() || undefined,
        createdAt: t, updatedAt: t, newsroomReporterId: reporterId, invitedAt: t,
      });
      tambahAudit(s, 'tambah-pengguna', actor, { id: baharuId, name: nama },
        `Peranan: Wartawan (dikunci) · Status: ${STATUS_LABEL[form.status]} · E-mel: ${emel}`);
    }, 'Akaun wartawan baharu dicipta.');

    addReporter({
      id: reporterId, name: nama, email: emel, active: form.status === 'aktif',
      accountId: baharuId, phone: form.phone.trim() || undefined, position: form.title.trim() || 'Wartawan',
      avatarUrl: form.avatarUrl || undefined, createdAt: t, status: form.status,
    });

    setFormOpen(false);
  }

  /* ------------------------------ TINDAKAN ------------------------------ */

  function ubahStatus(u: UserProfile, status: UserStatus) {
    const t = new Date().toISOString();
    const audit = status === 'aktif' ? 'aktifkan-pengguna' : status === 'digantung' ? 'gantung-pengguna' : 'nyahaktif-pengguna';
    simpan((s) => {
      s.reporters = s.reporters.map((x) => x.id === u.id ? { ...x, status, updatedAt: t } : x);
      tambahAudit(s, audit, actor, { id: u.id, name: u.fullName },
        `Status: ${STATUS_LABEL[u.status]} → ${STATUS_LABEL[status]}. Artikel, laporan dan media tidak disentuh.`);
    }, status === 'aktif' ? 'Akaun diaktifkan semula.' : status === 'digantung' ? 'Akaun digantung.' : 'Akaun dinyahaktifkan — rekod editorial kekal.');
    if (u.newsroomReporterId) updateReporter(u.newsroomReporterId, { active: status === 'aktif', status });
    setAksi(null);
  }

  function buangAkaun(u: UserProfile) {
    const t = new Date().toISOString();
    const jumlahArtikel = bilArtikel(u);
    simpan((s) => {
      s.reporters = s.reporters.filter((x) => x.id !== u.id);
      tambahAudit(s, 'buang-pengguna', actor, { id: u.id, name: u.fullName },
        `Akaun dibuang. ${jumlahArtikel} artikel dan semua rekod editorial dikekalkan — penulis asal kekal pada setiap artikel.`);
    }, 'Akaun dibuang. Artikel dan rekod editorial dikekalkan.');
    if (u.newsroomReporterId) removeReporter(u.newsroomReporterId);
    setAksi(null);
  }

  if (!store) {
    return <div className="um-loading">Memuatkan senarai akaun…</div>;
  }

  const jumlahArteri = articles.length;
  const auditTeratas = store.audit.slice(0, 40);

  return (
    <div className="um-wrap">
      {/* Kepala */}
      <section className="um-hero">
        <div>
          <span className="um-kicker">PENTADBIRAN AKAUN</span>
          <h2>Akaun &amp; Peranan Newsroom</h2>
          <p>
            Cipta akaun wartawan, tetapkan status dan jejak setiap perubahan. Akaun Ketua Editor
            tunggal disediakan oleh sistem dan tidak boleh ditambah melalui borang ini.
          </p>
        </div>
        <div className="um-hero-stats">
          <div><strong>{kira.semua}</strong><span>jumlah akaun</span></div>
          <div><strong>{kira.aktif}</strong><span>aktif</span></div>
          <div><strong>{kira['tidak-aktif'] + kira.digantung}</strong><span>disekat</span></div>
        </div>
      </section>

      <div className="um-limit">
        <ShieldCheck size={16} />
        <p><strong>Prototaip UI.</strong> {AUTH_LIMITS.ringkas} Peranan di sini mengawal paparan menu, bukan keselamatan pelayan.</p>
      </div>

      {/* Tab */}
      <div className="um-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'akaun'} className={tab === 'akaun' ? 'active' : ''} onClick={() => setTab('akaun')}>
          <UserPlus size={16} /> Akaun pengguna <b>{kira.semua}</b>
        </button>
        <button role="tab" aria-selected={tab === 'audit'} className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>
          <History size={16} /> Jejak audit <b>{store.audit.length}</b>
        </button>
      </div>

      {toast && <div className="um-toast" role="status"><CheckCircle2 size={16} /> {toast}</div>}

      {tab === 'akaun' ? (
        <>
          {/* Alat */}
          <div className="um-toolbar">
            <label className="um-search">
              <Search size={16} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama, e-mel atau ID pengguna…" />
              {query && <button onClick={() => setQuery('')} aria-label="Kosongkan carian"><X size={14} /></button>}
            </label>
            <div className="um-filters">
              <button className={statusFilter === 'semua' ? 'active' : ''} onClick={() => setStatusFilter('semua')}>Semua <b>{kira.semua}</b></button>
              {STATUS_ORDER.map((s) => (
                <button key={s} className={statusFilter === s ? 'active' : ''} onClick={() => setStatusFilter(s)}>
                  {STATUS_LABEL[s]} <b>{kira[s]}</b>
                </button>
              ))}
            </div>
            <button className="um-add" onClick={bukaTambah}><Plus size={16} /> Tambah wartawan</button>
          </div>

          {/* Jadual */}
          <div className="um-table-wrap">
            <table className="um-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>E-mel</th>
                  <th>ID pengguna</th>
                  <th>Peranan</th>
                  <th>Tarikh dicipta</th>
                  <th>Status</th>
                  <th className="num">Artikel</th>
                  <th className="act">Tindakan</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const ketua = u.role === 'ketua-editor';
                  return (
                    <tr key={u.id} className={ketua ? 'chief' : ''}>
                      <td>
                        <div className="um-person">
                          <span className="um-avatar">
                            {u.avatarUrl ? <img src={u.avatarUrl} alt="" /> : u.fullName.slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <strong>{u.fullName}</strong>
                            <small>{u.title ?? (ketua ? 'Ketua Editor' : 'Wartawan')}</small>
                          </div>
                        </div>
                      </td>
                      <td className="mono">{u.email}</td>
                      <td className="mono">{u.username}</td>
                      <td><span className={cxRole(ketua)}>{ROLE_LABEL[u.role]}</span></td>
                      <td>{tarikh(u.createdAt)}</td>
                      <td><span className={`um-status ${u.status}`}>{STATUS_LABEL[u.status]}</span></td>
                      <td className="num">{bilArtikel(u)}</td>
                      <td className="act">
                        {ketua ? (
                          <span className="um-locked" title="Akaun Ketua Editor tunggal — tidak boleh diubah atau dibuang">
                            <ShieldCheck size={14} /> Dikunci
                          </span>
                        ) : (
                          <div className="um-actions">
                            <button onClick={() => bukaSunting(u)} title="Sunting akaun">Sunting</button>
                            {u.status === 'aktif' ? (
                              <>
                                <button onClick={() => setAksi({ kind: 'nyahaktif', user: u })} title="Nyahaktifkan akaun">
                                  <UserMinus size={14} /> Nyahaktif
                                </button>
                                <button onClick={() => setAksi({ kind: 'gantung', user: u })} title="Gantung akaun">Gantung</button>
                              </>
                            ) : (
                              <button onClick={() => ubahStatus(u, 'aktif')} title="Aktifkan semula">
                                <UserCheck size={14} /> Aktifkan
                              </button>
                            )}
                            <button className="danger" onClick={() => setAksi({ kind: 'buang', user: u })} title="Buang akaun">
                              <Trash2 size={14} /> Buang
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={8} className="um-empty">Tiada akaun sepadan dengan carian ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="um-foot-note">
            Jumlah artikel keseluruhan dalam arkib: <b>{jumlahArteri}</b> · Tugasan: <b>{assignments.length}</b> ·
            Mesej: <b>{messages.length}</b>. Membuang akaun <b>tidak</b> mengubah angka ini.
          </p>
          <div className="um-links">
            <a href="/" className="um-link-card">
              <span>Portal Pembaca</span>
              <strong>Lihat laman utama BBK</strong>
              <small>Pratonton paparan awam dalam tab baharu</small>
            </a>
            <a href="/login" className="um-link-card">
              <span>Log Masuk</span>
              <strong>Halaman Newsroom Access</strong>
              <small>Hantar pautan ini kepada wartawan baharu</small>
            </a>
          </div>
        </>
      ) : (
        <div className="um-audit">
          {auditTeratas.length === 0 ? (
            <p className="um-empty">Belum ada tindakan direkodkan. Tambah atau sunting akaun untuk mula merekod.</p>
          ) : (
            <ul>
              {auditTeratas.map((a: AuditEntry) => (
                <li key={a.id}>
                  <span className="um-audit-dot" aria-hidden="true" />
                  <div>
                    <strong>{AUDIT_LABEL[a.action]}</strong>
                    <p>{a.targetName} — {a.detail}</p>
                    <small>oleh {a.actorName} · {masa(a.createdAt)}</small>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="um-foot-note">Audit ini disimpan dalam pelayar ini sahaja (localStorage). Apabila Supabase disambungkan, audit mesti ditulis oleh pelayan.</p>
        </div>
      )}

      {/* ---------------- Borang ---------------- */}
      {formOpen && (
        <div className="um-modal" role="dialog" aria-modal="true" aria-label={editing ? 'Sunting akaun' : 'Tambah wartawan'}>
          <div className="um-modal-card">
            <header>
              <div>
                <span className="um-kicker">{editing ? 'SUNTING AKAUN' : 'AKAUN BAHARU'}</span>
                <h3>{editing ? 'Sunting maklumat wartawan' : 'Tambah wartawan'}</h3>
              </div>
              <button onClick={() => setFormOpen(false)} aria-label="Tutup borang"><X size={18} /></button>
            </header>

            <form onSubmit={hantarBorang} className="um-form">
              <div className="um-avatar-row">
                <span className="um-avatar big">
                  {form.avatarUrl ? <img src={form.avatarUrl} alt="Pratonton gambar profil" /> : <ImagePlus size={20} />}
                </span>
                <div>
                  <label className="um-file">
                    <ImagePlus size={15} /> {form.avatarUrl ? 'Tukar gambar profil' : 'Muat naik gambar profil'}
                    <input type="file" accept="image/*" onChange={(e) => pilihAvatar(e.target.files?.[0])} />
                  </label>
                  <small>Pilihan. Dimampatkan dalam pelayar sebelum disimpan.</small>
                  {form.avatarUrl && <button type="button" className="um-clear" onClick={() => setForm((f) => ({ ...f, avatarUrl: '' }))}>Buang gambar</button>}
                </div>
              </div>

              <div className="um-grid">
                <label className="um-field">
                  <span>Nama penuh <i>*</i></span>
                  <input value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} placeholder="cth. Nurul Aisyah binti Rahman" />
                </label>
                <label className="um-field">
                  <span>E-mel <i>*</i></span>
                  <span className="um-input-icon"><Mail size={15} /><input value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="nama@contoh.com" /></span>
                </label>
                <label className="um-field">
                  <span>ID pengguna <i>*</i></span>
                  <input value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} placeholder="cth. nurul.aisyah" />
                </label>
                <label className="um-field">
                  <span>Nombor telefon <small>(pilihan)</small></span>
                  <span className="um-input-icon"><Phone size={15} /><input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="cth. 012-345 6789" /></span>
                </label>
                <label className="um-field">
                  <span>Jawatan <small>(pilihan)</small></span>
                  <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="cth. Wartawan Biro Sukan" />
                </label>
                <label className="um-field">
                  <span>Status</span>
                  <span className="um-select">
                    <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as UserStatus }))}>
                      {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                    <ChevronDown size={15} />
                  </span>
                </label>
                <label className="um-field full">
                  <span>Catatan dalaman <small>(pilihan — tidak dipaparkan kepada wartawan)</small></span>
                  <textarea rows={2} value={form.internalNote} onChange={(e) => setForm((f) => ({ ...f, internalNote: e.target.value }))} placeholder="cth. Bertugas di Biro Sukan mulai Januari." />
                </label>
              </div>

              <div className="um-role-lock">
                <ShieldCheck size={16} />
                <div>
                  <strong>Peranan: WARTAWAN (dikunci)</strong>
                  <p>Borang ini tidak boleh mencipta Ketua Editor kedua. Hanya satu akaun Ketua Editor wujud dalam sistem.</p>
                </div>
              </div>

              <div className="um-pw-note">
                <AlertTriangle size={15} />
                <p>Tiada medan kata laluan. Akaun ini <b>tidak mempunyai kata laluan</b> — prototaip UI tanpa pengesahan identiti. Pelaksanaan Supabase akan menghantar jemputan e-mel untuk menetapkan kata laluan.</p>
              </div>

              {formError && <div className="um-form-error" role="alert"><AlertTriangle size={15} /> {formError}</div>}

              <footer>
                <button type="button" className="ghost" onClick={() => setFormOpen(false)}>Batal</button>
                <button type="submit" className="primary">{editing ? 'Simpan perubahan' : 'Cipta akaun wartawan'}</button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- Dialog pengesahan ---------------- */}
      {aksi && (
        <div className="um-modal" role="dialog" aria-modal="true" aria-label="Pengesahan tindakan">
          <div className="um-modal-card narrow">
            <header>
              <div>
                <span className="um-kicker">{aksi.kind === 'buang' ? 'PENGESAHAN PEMADAMAN' : 'PENGESAHAN STATUS'}</span>
                <h3>
                  {aksi.kind === 'buang' ? 'Buang akaun ini?' : aksi.kind === 'nyahaktif' ? 'Nyahaktifkan akaun?' : aksi.kind === 'gantung' ? 'Gantung akaun?' : 'Aktifkan semula?'}
                </h3>
              </div>
              <button onClick={() => setAksi(null)} aria-label="Tutup dialog"><X size={18} /></button>
            </header>

            <div className="um-confirm-body">
              <p className="um-confirm-name">{aksi.user.fullName} <span className="mono">({aksi.user.username})</span></p>

              {aksi.kind === 'buang' ? (
                <>
                  <p>Akaun ini akan dibuang daripada senarai pengguna. Tindakan ini tidak boleh dibatalkan.</p>
                  <div className="um-keep-box">
                    <CheckCircle2 size={16} />
                    <div>
                      <strong>Tidak terjejas:</strong>
                      <ul>
                        <li>{bilArtikel(aksi.user)} artikel yang ditulis — penulis asal <b>{aksi.user.fullName}</b> kekal pada setiap artikel.</li>
                        <li>Laporan, gambar/media, mesej dan rekod semakan editorial.</li>
                        <li>Tugasan lampau dan arkib penerbitan.</li>
                      </ul>
                    </div>
                  </div>
                  <p className="um-advice"><AlertTriangle size={14} /> Pertimbangkan <b>Nyahaktif</b> — lebih selamat kerana rekod kekal boleh diurus semula.</p>
                </>
              ) : aksi.kind === 'nyahaktif' ? (
                <p>Akaun tidak lagi boleh log masuk. Semua artikel dan rekod editorial kekal, dan akaun boleh diaktifkan semula bila-bila masa.</p>
              ) : aksi.kind === 'gantung' ? (
                <p>Akaun digantung serta-merta. Bezanya dengan <i>Tidak Aktif</i>: digantung digunakan untuk siasatan. Artikel dan rekod kekal.</p>
              ) : (
                <p>Akaun akan kembali aktif dan boleh log masuk semula.</p>
              )}
            </div>

            <footer className="um-confirm-foot">
              <button className="ghost" onClick={() => setAksi(null)}>Batal</button>
              {aksi.kind === 'buang' && (
                <button className="ghost warn" onClick={() => ubahStatus(aksi.user, 'tidak-aktif')}>Nyahaktif sahaja</button>
              )}
              <button
                className={aksi.kind === 'buang' ? 'danger' : 'primary'}
                onClick={() => {
                  if (aksi.kind === 'buang') buangAkaun(aksi.user);
                  else if (aksi.kind === 'aktifkan') ubahStatus(aksi.user, 'aktif');
                  else ubahStatus(aksi.user, aksi.kind === 'nyahaktif' ? 'tidak-aktif' : 'digantung');
                }}
              >
                {aksi.kind === 'buang' ? 'Ya, buang akaun' : aksi.kind === 'nyahaktif' ? 'Nyahaktifkan' : aksi.kind === 'gantung' ? 'Gantung akaun' : 'Aktifkan'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}

function cxRole(ketua: boolean) {
  return ketua ? 'um-role chief' : 'um-role';
}
