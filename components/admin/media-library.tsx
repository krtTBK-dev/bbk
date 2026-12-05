'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, Check, Copy, FileImage, Film, FolderOpen, ImagePlus, Library, Link2, Search, Trash2, Upload, Video, X } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { categories } from '@/lib/data';
import { cx, formatDate } from '@/lib/utils';

export function MediaLibrary() {
  const { articles, media, activeRole, activeReporterId, addMedia, deleteMedia } = useNewsroom();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [type, setType] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'image' as 'image' | 'video' | 'poster', url: '', credit: '', category: 'berita-komuniti' });
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const assets = useMemo(() => {
    const scopedArticles = activeRole === 'reporter' ? articles.filter((article) => article.reporterId === activeReporterId) : articles;
    interface AssetRow { id: string; name: string; type: 'image' | 'video' | 'poster'; url: string; credit: string; category: string; createdAt: string; localOnly: boolean; articleId?: string }
    const articleAssets: AssetRow[] = scopedArticles.flatMap((article) => [
      { id: `article-${article.id}`, name: article.title, type: 'image' as const, url: article.heroImage, credit: article.imageCredit, category: article.category, createdAt: article.updatedAt, localOnly: true, articleId: article.id },
      ...article.additionalImages.map((url, index) => ({ id: `article-${article.id}-${index}`, name: `${article.title} — tambahan ${index + 1}`, type: 'image' as const, url, credit: article.imageCredit, category: article.category, createdAt: article.updatedAt, localOnly: true, articleId: article.id })),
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

  function uploadFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Pilih fail gambar yang sah.'); return; }
    if (file.size > 800 * 1024) { setError('Had setiap fail demo ialah 800 KB.'); return; }
    const reader = new FileReader();
    reader.onload = () => { setForm((current) => ({ ...current, url: String(reader.result), name: current.name || file.name })); setError(''); };
    reader.readAsDataURL(file);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.url || !form.credit || !form.name) { setError('Nama, fail/pautan dan kredit media diperlukan.'); return; }
    addMedia(form);
    setForm({ name: '', type: 'image', url: '', credit: '', category: 'berita-komuniti' });
    setModalOpen(false); setError('');
  }

  async function copy(url: string) {
    await navigator.clipboard.writeText(url.startsWith('data:') ? '[Data URL tempatan — tidak sesuai dikongsi]' : url);
    setCopied(url); window.setTimeout(() => setCopied(''), 1800);
  }

  return (
    <div className="media-library-page">
      <div className="admin-section-actions"><div className="media-storage-note"><Library size={19} /><div><strong>{assets.length} aset tempatan</strong><span>Gambar artikel dan muat naik bebas · bukan Supabase Storage</span></div></div><button className="button admin-primary-button" onClick={() => setModalOpen(true)}><Upload size={16} /> Tambah media</button></div>
      <div className="media-local-warning"><AlertCircle size={17} /><p>Muat naik disimpan sebagai data URL dalam localStorage (maksimum 800 KB). Jangan gunakan untuk arkib media sebenar; sambungkan storan awan sebelum pelancaran.</p></div>
      <section className="admin-panel media-panel">
        <div className="admin-filter-bar"><div className="admin-search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama atau kredit media…" /></div><select value={type} onChange={(event) => setType(event.target.value)}><option value="all">Semua jenis</option><option value="image">Gambar</option><option value="poster">Poster</option><option value="video">Video</option></select><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Semua album / kategori</option>{categories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select></div>
        <div className="media-grid">{filtered.map((asset) => <article className="media-card" key={asset.id}><div className="media-thumbnail">{asset.type === 'video' ? <div className="video-placeholder"><Video size={34} /><span>PAUTAN VIDEO</span></div> : <img src={asset.url} alt={asset.name} />}<span className="media-type-badge">{asset.type === 'video' ? <Film size={12} /> : <FileImage size={12} />}{asset.type}</span></div><div className="media-card-body"><h3>{asset.name}</h3><p>Kredit: {asset.credit}</p><div><span>{asset.category}</span><time>{formatDate(asset.createdAt)}</time></div></div><div className="media-card-actions"><button onClick={() => copy(asset.url)}>{copied === asset.url ? <Check size={14} /> : <Copy size={14} />}{copied === asset.url ? 'Disalin' : 'Salin URL'}</button>{media.some((item) => item.id === asset.id) ? <button className="media-delete" onClick={() => { if (window.confirm('Padam aset bebas ini daripada pustaka tempatan?')) deleteMedia(asset.id); }}><Trash2 size={14} /> Padam</button> : <span>Daripada artikel</span>}</div></article>)}</div>
        {!filtered.length && <div className="admin-empty-state"><FolderOpen size={38} /><h3>Tiada media sepadan.</h3><p>Tambah media baharu atau ubah penapis.</p></div>}
        <div className="admin-table-footer"><span>{filtered.length} aset dipaparkan</span><small>Aset yang berasal daripada artikel perlu diubah melalui laporan berkaitan.</small></div>
      </section>

      {modalOpen && <div className="admin-modal-layer"><button className="admin-modal-backdrop" onClick={() => setModalOpen(false)} /><form className="admin-modal media-modal" onSubmit={submit}><div className="admin-modal-head"><div><span className="eyebrow">MEDIA LIBRARY</span><h2>Tambah aset media</h2><p>Rekodkan kredit dan kategori bersama setiap aset.</p></div><button type="button" onClick={() => setModalOpen(false)}><X /></button></div><div className="admin-modal-body">{error && <div className="form-inline-error"><AlertCircle size={16} />{error}</div>}<div className="media-type-selector">{(['image', 'poster', 'video'] as const).map((item) => <button type="button" key={item} className={cx(form.type === item && 'active')} onClick={() => setForm((current) => ({ ...current, type: item, url: '' }))}>{item === 'video' ? <Video size={19} /> : <ImagePlus size={19} />}{item === 'image' ? 'Gambar' : item === 'poster' ? 'Poster' : 'Pautan video'}</button>)}</div><label>Nama aset<input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Nama yang mudah dicari" required /></label>{form.type === 'video' ? <label>URL video<input type="url" value={form.url} onChange={(event) => setForm((current) => ({ ...current, url: event.target.value }))} placeholder="https://…" required /></label> : <div className="media-upload-drop"><ImagePlus size={30} /><strong>Pilih fail gambar</strong><p>{process.env.NEXT_PUBLIC_SUPABASE_URL ? "Muat naik binari belum diaktifkan; bucket Storage dan polisi RLS belum disediakan." : "Demo tanpa backend: fail hanya disimpan pada pelayar ini (maksimum 800 KB)."}</p><label className="upload-button"><Upload size={16} /> Pilih fail<input type="file" accept="image/*" disabled={Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL)} onChange={uploadFile} /></label><label>Atau URL gambar<input type="url" value={form.url.startsWith("data:") ? "" : form.url} onChange={(event) => setForm((current) => ({ ...current, url: event.target.value }))} placeholder="https://…" /></label>{form.url && !form.url.startsWith("data:") && <img src={form.url} alt="Pratonton aset" />}</div>}<label>Kredit jurugambar / pemilik<input value={form.credit} onChange={(event) => setForm((current) => ({ ...current, credit: event.target.value }))} placeholder="Nama pencipta atau sumber media" required /></label><label>Kategori / album<select value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}>{categories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select></label></div><div className="admin-modal-footer"><button type="button" className="button admin-secondary-button" onClick={() => setModalOpen(false)}>Batal</button><button type="submit" className="button admin-primary-button"><Link2 size={16} /> Simpan aset</button></div></form></div>}
    </div>
  );
}
