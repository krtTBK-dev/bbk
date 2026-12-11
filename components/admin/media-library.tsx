'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, FileImage, Film, FolderOpen, ImagePlus, Library, Link2, Search, Trash2, Video, X } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import type { MediaAsset } from '@/lib/types';
import { cx, formatDate } from '@/lib/utils';

export function MediaLibrary() {
  const { articles, media, categories: allCategories, activeRole, activeReporterId, addMedia, uploadMedia, deleteMedia, storageConfigured } = useNewsroom();
  const categories = allCategories.filter((item) => item.active !== false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [type, setType] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<MediaAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'image' as 'image' | 'video' | 'poster', url: '', credit: '', category: categories[0]?.slug ?? '' });
  const [error, setError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [copied, setCopied] = useState('');

  // Categories arrive from Supabase after the component's first render.
  // Keep the upload form on a valid active category instead of retaining an empty
  // initial value that the media API correctly rejects with HTTP 400.
  useEffect(() => {
    if (!categories.length) return;
    setForm((current) => categories.some((item) => item.slug === current.category)
      ? current
      : { ...current, category: categories[0].slug });
  }, [categories]);

  const assets = useMemo(() => {
    const scopedArticles = activeRole === 'reporter' ? articles.filter((article) => article.reporterId === activeReporterId) : articles;
    interface AssetRow { id: string; name: string; type: 'image' | 'video' | 'poster'; url: string; storagePath?: string; credit: string; category: string; createdAt: string; localOnly: boolean; articleId?: string }
    const articleAssets: AssetRow[] = scopedArticles.flatMap((article) => [
      { id: `article-${article.id}`, name: article.title, type: 'image' as const, url: article.heroImage, credit: article.imageCredit, category: article.category, createdAt: article.updatedAt, localOnly: false, articleId: article.id },
      ...article.additionalImages.map((url, index) => ({ id: `article-${article.id}-${index}`, name: `${article.title} — tambahan ${index + 1}`, type: 'image' as const, url, credit: article.imageCredit, category: article.category, createdAt: article.updatedAt, localOnly: false, articleId: article.id })),
    ]);
    const unique = new Map<string, AssetRow>();
    [...media, ...articleAssets].forEach((asset) => { if (!unique.has(asset.url)) unique.set(asset.url, asset); });
    return Array.from(unique.values());
  }, [articles, media, activeRole, activeReporterId]);

  const filtered = assets.filter((asset) => {
    if (type !== 'all' && asset.type !== type) return false;
    if (category !== 'all' && asset.category !== category) return false;
    if (query && !`${asset.name} ${asset.credit}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  function openReplace(asset: MediaAsset) {
    setReplaceTarget(asset);
    setForm({ name: asset.name, type: asset.type === 'poster' ? 'poster' : 'image', url: '', credit: asset.credit, category: asset.category });
    setFile(null); setError(''); setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false); setReplaceTarget(null); setFile(null); setError('');
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.credit.trim() || !form.name.trim()
        || (replaceTarget && !file)
        || (form.type === 'video' && !form.url)
        || (form.type !== 'video' && !replaceTarget && !file && !form.url)) {
      setError(replaceTarget ? 'Pilih fail gantian dan lengkapkan nama serta kredit.' : 'Nama, fail/pautan dan kredit media diperlukan.'); return;
    }
    setBusy(true); setError('');
    const saved = file && form.type !== 'video'
      ? await uploadMedia({ name: form.name, type: form.type, credit: form.credit, category: form.category }, file, replaceTarget?.id)
      : await addMedia(form);
    setBusy(false);
    if (!saved) { setError('Media tidak disimpan. Semak mesej backend dan konfigurasi Supabase Storage.'); return; }
    setForm({ name: '', type: 'image', url: '', credit: '', category: categories[0]?.slug ?? '' });
    setFile(null); setReplaceTarget(null); setModalOpen(false); setError('');
  }

  async function removeAsset(asset: MediaAsset) {
    const isStorageObject = Boolean(asset.storagePath);
    const message = isStorageObject
      ? 'Padam fail ini secara kekal daripada Storage? Tindakan ditolak jika imej masih digunakan dalam artikel.'
      : 'Sembunyikan pautan media ini daripada pustaka?';
    if (!window.confirm(message)) return;
    const ok = await deleteMedia(asset.id);
    if (!ok) setError('Aset tidak dipadam. Ia mungkin masih digunakan oleh artikel; semak mesej backend di bahagian atas halaman.');
  }

  async function copy(url: string) {
    await navigator.clipboard.writeText(url.startsWith('data:') ? '[Data URL tempatan — tidak sesuai dikongsi]' : url);
    setCopied(url); window.setTimeout(() => setCopied(''), 1800);
  }

  return (
    <div className="media-library-page">
      <div className="admin-section-actions"><div className="media-storage-note"><Library size={19} /><div><strong>{assets.length} aset editorial</strong><span>Rekod daripada artikel dan metadata media Supabase</span></div></div><button className="button admin-primary-button" onClick={() => setModalOpen(true)}><ImagePlus size={16} /> Tambah media</button></div>
      <div className={`media-local-warning ${storageConfigured ? 'media-storage-ready' : ''}`} role="status">
        {storageConfigured ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
        <p>{storageConfigured === null
          ? 'Status Supabase Storage sedang disemak.'
          : storageConfigured
            ? 'Bucket newsroom-media boleh dicapai melalui sesi editor. Percubaan muat naik JPEG, PNG, WebP atau GIF sehingga 10 MB akan mengesahkan polisi tulis sebenar.'
            : 'Bucket newsroom-media belum dikonfigurasi atau tidak dapat dicapai. Muat naik fail tidak tersedia; URL HTTPS masih boleh direkodkan jika API editorial aktif.'}</p>
      </div>
      {error && !modalOpen && <div className="form-inline-error" role="alert">{error}</div>}
      <section className="admin-panel media-panel">
        <div className="admin-filter-bar"><div className="admin-search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama atau kredit media…" /></div><select value={type} onChange={(event) => setType(event.target.value)}><option value="all">Semua jenis</option><option value="image">Gambar</option><option value="poster">Poster</option><option value="video">Video</option></select><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Semua album / kategori</option>{categories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select></div>
        <div className="media-grid">{filtered.map((asset) => <article className="media-card" key={asset.id}><div className="media-thumbnail">{asset.type === 'video' ? <div className="video-placeholder"><Video size={34} /><span>PAUTAN VIDEO</span></div> : <img src={asset.url} alt={asset.name} />}<span className="media-type-badge">{asset.type === 'video' ? <Film size={12} /> : <FileImage size={12} />}{asset.type}</span></div><div className="media-card-body"><h3>{asset.name}</h3><p>Kredit: {asset.credit}</p><div><span>{asset.category}</span><time>{formatDate(asset.createdAt)}</time></div></div><div className="media-card-actions"><button onClick={() => copy(asset.url)}>{copied === asset.url ? <Check size={14} /> : <Copy size={14} />}{copied === asset.url ? 'Disalin' : 'Salin URL'}</button>{media.some((item) => item.id === asset.id) ? <><button onClick={() => openReplace(asset)} disabled={!asset.storagePath}><ImagePlus size={14} /> Ganti fail</button><button className="media-delete" onClick={() => void removeAsset(asset)}><Trash2 size={14} /> {asset.storagePath ? 'Padam Storage' : 'Sembunyikan'}</button></> : <span>Daripada artikel</span>}</div></article>)}</div>
        {!filtered.length && <div className="admin-empty-state"><FolderOpen size={38} /><h3>Tiada media sepadan.</h3><p>Tambah media baharu atau ubah penapis.</p></div>}
        <div className="admin-table-footer"><span>{filtered.length} aset dipaparkan</span><small>Aset yang berasal daripada artikel perlu diubah melalui laporan berkaitan.</small></div>
      </section>

      {modalOpen && <div className="admin-modal-layer"><button className="admin-modal-backdrop" onClick={closeModal} /><form className="admin-modal media-modal" onSubmit={submit}><div className="admin-modal-head"><div><span className="eyebrow">MEDIA LIBRARY</span><h2>{replaceTarget ? 'Ganti fail Storage' : 'Tambah aset media'}</h2><p>{replaceTarget ? 'Fail baharu akan menggantikan objek pada pautan Storage yang sama.' : 'Rekodkan kredit dan kategori bersama setiap aset.'}</p></div><button type="button" onClick={closeModal}><X /></button></div><div className="admin-modal-body">{error && <div className="form-inline-error"><AlertCircle size={16} />{error}</div>}{!replaceTarget && <div className="media-type-selector">{(['image', 'poster', 'video'] as const).map((item) => <button type="button" key={item} className={cx(form.type === item && 'active')} onClick={() => { setForm((current) => ({ ...current, type: item, url: '' })); setFile(null); }}>{item === 'video' ? <Video size={19} /> : <ImagePlus size={19} />}{item === 'image' ? 'Gambar' : item === 'poster' ? 'Poster' : 'Pautan video'}</button>)}</div>}<label>Nama aset<input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Nama yang mudah dicari" required /></label>{form.type === 'video' ? <label>URL video<input type="url" value={form.url} onChange={(event) => setForm((current) => ({ ...current, url: event.target.value }))} placeholder="https://…" required /></label> : <div className="media-upload-drop"><ImagePlus size={30} /><strong>Muat naik gambar</strong><p>JPEG, PNG, WebP atau GIF sehingga 10 MB. Fail disimpan dalam bucket newsroom-media.</p><label>{replaceTarget ? 'Pilih fail gantian' : 'Pilih fail'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={storageConfigured !== true || busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>{file && <small>{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</small>}{!replaceTarget && <><label>Atau URL HTTPS<input type="url" value={form.url} onChange={(event) => setForm((current) => ({ ...current, url: event.target.value }))} placeholder="https://…" /></label>{form.url && <img src={form.url} alt="Pratonton aset" />}</>}</div>}<label>Kredit jurugambar / pemilik<input value={form.credit} onChange={(event) => setForm((current) => ({ ...current, credit: event.target.value }))} placeholder="Nama pencipta atau sumber media" required /></label><label>Kategori / album<select value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}>{categories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select></label></div><div className="admin-modal-footer"><button type="button" className="button admin-secondary-button" disabled={busy} onClick={closeModal}>Batal</button><button type="submit" disabled={busy} className="button admin-primary-button"><Link2 size={16} /> {busy ? 'Menyimpan…' : replaceTarget ? 'Ganti fail' : 'Simpan aset'}</button></div></form></div>}
    </div>
  );
}
