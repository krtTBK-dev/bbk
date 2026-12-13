'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Archive, ArrowRight, CalendarClock, CheckCircle2, ChevronDown, ChevronUp, Clock, FileEdit, Files, History, Megaphone, Search, Send, Star, Trash2, Undo2, X, Plus } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import type { Article } from '@/lib/types';
import { articleStatusLabels, cx, formatDate } from '@/lib/utils';

type ModalAction = 'now' | 'schedule' | 'draft' | 'archive' | 'retract' | 'correct';

export function PublicationManager() {
  const { articles, reviews, media, categories: allCategories, publishArticle, updateArticle, submitArticleForReview, deleteArticle, saveReport, uploadMedia } = useNewsroom();
  const categories = allCategories.filter((category) => category.active !== false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [expanded, setExpanded] = useState<string>();
  const [modal, setModal] = useState<{ article: Article; action: ModalAction }>();
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [placementBusy, setPlacementBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<Article>();
  const [deleteTarget, setDeleteTarget] = useState<Article>();
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const editorFormRef = useRef<HTMLFormElement>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageUploadError, setImageUploadError] = useState('');
  const [imageCreditMode, setImageCreditMode] = useState<'fill' | 'skip'>('fill');
  const [draftForm, setDraftForm] = useState({ title: '', summary: '', body: '', category: categories[0]?.slug ?? '', heroImage: '', additionalImages: [] as string[], imageCredit: '', sources: '' });
  useEffect(() => {
    if (!categories.length) return;
    setDraftForm((current) => allCategories.some((item) => item.slug === current.category)
      ? current
      : { ...current, category: categories[0].slug });
  }, [allCategories, categories]);

  const filtered = useMemo(() => articles.filter((article) => {
    if (status !== 'all' && article.status !== status) return false;
    if (query && !`${article.title} ${article.reporterName}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  }).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()), [articles, query, status]);

  function openModal(article: Article, action: ModalAction) {
    setModal({ article, action }); setReason(''); setDate(''); setError('');
  }

  async function execute() {
    if (!modal) return;
    const { article, action } = modal;
    setActionBusy(true);
    let saved = false;
    if (action === 'schedule') {
      if (!date || new Date(date).getTime() <= Date.now()) { setActionBusy(false); setError('Pilih tarikh dan masa pada masa hadapan.'); return; }
      saved = await publishArticle(article.id, 'schedule', { date: new Date(date).toISOString(), reason: `Dijadualkan oleh editor pada ${formatDate(new Date(date).toISOString(), true)}.` });
      if (saved) setFeedback('Jadual disimpan. Penerbitan automatik belum diaktifkan; editor perlu mengesahkan dan menerbitkan secara manual.');
    } else if (action === 'correct') {
      if (!reason.trim()) { setActionBusy(false); setError('Catatan pembetulan diperlukan.'); return; }
      saved = await updateArticle(article.id, { correctionNote: reason.trim(), correctedAt: new Date().toISOString() }, reason.trim());
      if (saved) setFeedback('Catatan pembetulan disimpan dan kini dipaparkan pada artikel.');
    } else {
      if (action === 'retract' && !reason.trim()) { setActionBusy(false); setError('Alasan penarikan balik wajib direkodkan.'); return; }
      saved = await publishArticle(article.id, action, { reason: reason.trim() || undefined });
      if (saved) setFeedback(action === 'now' ? 'Artikel diterbitkan dalam pangkalan data editorial. Buka pautan awam untuk mengesahkan paparan.' : action === 'archive' ? 'Artikel diarkibkan dan disembunyikan daripada pembaca.' : action === 'retract' ? 'Artikel ditarik balik dengan rekod alasan.' : 'Artikel disimpan semula sebagai draf.');
    }
    if (!saved) { setActionBusy(false); setError('Perubahan tidak disimpan. Semak mesej backend di bahagian atas halaman.'); return; }
    setActionBusy(false);
    setModal(undefined); setReason(''); setDate(''); setError('');
    window.setTimeout(() => setFeedback(''), 5000);
  }

  async function togglePlacement(article: Article, field: 'lead' | 'editorPick') {
    if (placementBusy) return;
    setPlacementBusy(true); setError(''); setFeedback('');
    try {
      const enabled = !article[field];
      const saved = await updateArticle(article.id, { [field]: enabled }, field === 'lead'
        ? (enabled ? 'Ditetapkan sebagai berita utama.' : 'Berita utama diturunkan.')
        : (enabled ? 'Ditetapkan sebagai pilihan editor.' : 'Pilihan editor ditarik balik.'));
      if (!saved) {
        setError('Tetapan penempatan tidak disimpan. Semak mesej backend di bahagian atas halaman.');
        return;
      }
      setFeedback(field === 'lead'
        ? (enabled ? 'Artikel ditetapkan sebagai berita utama.' : 'Artikel tidak lagi menjadi berita utama.')
        : (enabled ? 'Artikel ditetapkan sebagai pilihan editor.' : 'Artikel dikeluarkan daripada pilihan editor.'));
    } catch {
      setError('Backend gagal menyimpan tetapan penempatan. Tiada kejayaan disahkan.');
    } finally {
      setPlacementBusy(false);
    }
  }

  function startEditing(article: Article) {
    setEditingArticle(article);
    setDraftForm({ title: article.title, summary: article.summary, body: article.body, category: article.category, heroImage: article.heroImage, additionalImages: article.additionalImages ?? [], imageCredit: article.imageCredit === 'Kredit tidak dinyatakan' ? '' : article.imageCredit, sources: article.sources });
    setImageCreditMode(article.imageCredit?.trim() && article.imageCredit !== 'Kredit tidak dinyatakan' ? 'fill' : 'skip');
    setCreateOpen(true);
    setError('');
  }

  useEffect(() => {
    if (createOpen) editorFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [createOpen, editingArticle]);

  function closeDraftForm() {
    setEditingArticle(undefined);
    setImageUploadError('');
    setImageCreditMode('fill');
    setDraftForm({ title: '', summary: '', body: '', category: categories[0]?.slug ?? '', heroImage: '', additionalImages: [], imageCredit: '', sources: '' });
    setCreateOpen(false);
  }

  async function uploadHeroImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImageUploadError('');
    if (!draftForm.category) { setImageUploadError('Pilih kategori artikel sebelum memuat naik gambar.'); return; }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setImageUploadError('Format gambar yang diterima: JPG, PNG, WebP atau GIF.'); return;
    }
    if (file.size < 1 || file.size > 10 * 1024 * 1024) {
      setImageUploadError('Saiz gambar mesti kurang daripada 10 MB.'); return;
    }
    setImageBusy(true);
    try {
      const uploaded = await uploadMedia({
        name: draftForm.title.trim() || file.name.replace(/\\.[^.]+$/, ''),
        type: 'image',
        credit: imageCreditMode === 'skip' || !draftForm.imageCredit.trim() ? 'Kredit tidak dinyatakan' : draftForm.imageCredit.trim(),
        category: draftForm.category,
      }, file);
      if (!uploaded) {
        setImageUploadError('Gambar gagal dimuat naik. Semak mesej status backend di bahagian atas halaman dan pastikan sesi editor masih aktif.');
        return;
      }
      setDraftForm((current) => ({ ...current, heroImage: uploaded.url }));
    } catch {
      setImageUploadError('Muat naik gagal. Cuba semula selepas menyemak sambungan dan sesi editor.');
    } finally {
      setImageBusy(false);
    }
  }

  async function uploadAdditionalImages(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!selected.length) return;
    if (!draftForm.category) { setImageUploadError('Pilih kategori artikel sebelum memuat naik gambar.'); return; }

    const availableSlots = Math.max(0, 10 - draftForm.additionalImages.length);
    if (availableSlots === 0) {
      setImageUploadError('Had 10 gambar tambahan telah dicapai.');
      return;
    }

    const accepted: File[] = [];
    let rejectedCount = Math.max(0, selected.length - availableSlots);
    for (const file of selected.slice(0, availableSlots)) {
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
        rejectedCount += 1;
        continue;
      }
      if (file.size < 1 || file.size > 10 * 1024 * 1024) {
        rejectedCount += 1;
        continue;
      }
      accepted.push(file);
    }
    if (!accepted.length) {
      setImageUploadError('Tiada gambar yang layak dimuat naik. Gunakan JPG, PNG, WebP atau GIF, maksimum 10 MB setiap satu.');
      return;
    }

    setImageUploadError('');
    setImageBusy(true);
    let uploadedCount = 0;
    let failedCount = 0;
    try {
      for (const file of accepted) {
        try {
          const uploaded = await uploadMedia({
            name: `${draftForm.title.trim() || 'Gambar artikel'} — ${file.name}`,
            type: 'image',
            credit: imageCreditMode === 'skip' || !draftForm.imageCredit.trim() ? 'Kredit tidak dinyatakan' : draftForm.imageCredit.trim(),
            category: draftForm.category,
          }, file);
          if (!uploaded) {
            failedCount += 1;
            continue;
          }
          setDraftForm((current) => current.additionalImages.length < 10
            ? { ...current, additionalImages: [...current.additionalImages, uploaded.url] }
            : current);
          uploadedCount += 1;
        } catch {
          failedCount += 1;
        }
      }
    } finally {
      setImageBusy(false);
    }

    if (failedCount || rejectedCount) {
      setImageUploadError(`${uploadedCount} gambar berjaya dimuat naik; ${failedCount} gagal dan ${rejectedCount} ditolak atau melebihi had. Gambar yang berjaya dikekalkan dalam senarai.`);
    }
  }

  function moveAdditionalImage(index: number, direction: -1 | 1) {
    setDraftForm((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.additionalImages.length) return current;
      const additionalImages = [...current.additionalImages];
      [additionalImages[index], additionalImages[target]] = [additionalImages[target], additionalImages[index]];
      return { ...current, additionalImages };
    });
  }

  function removeAdditionalImage(index: number) {
    setDraftForm((current) => ({
      ...current,
      additionalImages: current.additionalImages.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  async function createDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draftForm.title.trim() || !draftForm.body.trim()) { setError('Tajuk dan kandungan artikel wajib diisi.'); return; }
    setDraftBusy(true); setError('');
    if (editingArticle) {
      const ok = await updateArticle(editingArticle.id, {
        title: draftForm.title.trim(), summary: draftForm.summary.trim(), body: draftForm.body.trim(),
        category: draftForm.category, heroImage: draftForm.heroImage.trim(), additionalImages: draftForm.additionalImages, imageCredit: draftForm.heroImage.trim() ? (imageCreditMode === 'skip' || !draftForm.imageCredit.trim() ? 'Kredit tidak dinyatakan' : draftForm.imageCredit.trim()) : draftForm.imageCredit.trim(),
        sources: draftForm.sources.trim(),
      }, 'Artikel disunting dan disimpan semula oleh Ketua Editor.');
      if (!ok) { setDraftBusy(false); setError('Suntingan tidak disimpan. Semak mesej backend di bahagian atas halaman.'); return; }
      setDraftBusy(false);
      closeDraftForm();
      setFeedback('Suntingan artikel disimpan dalam pangkalan data editorial.');
      return;
    }
    const savedId = await saveReport({ title: draftForm.title.trim(), summary: draftForm.summary.trim(), body: draftForm.body.trim(), category: draftForm.category, heroImage: draftForm.heroImage.trim(), additionalImages: draftForm.additionalImages, imageCredit: imageCreditMode === 'skip' || !draftForm.imageCredit.trim() ? 'Kredit tidak dinyatakan' : draftForm.imageCredit.trim(), coverageDate: new Date().toISOString().slice(0, 10), sources: draftForm.sources.trim() }, 'chief-editor', false);
    setDraftBusy(false);
    if (!savedId) { setError('Draf tidak disimpan; semak mesej backend di bahagian atas halaman.'); return; }
    closeDraftForm();
    setFeedback('Draf disimpan dalam pangkalan data editorial.');
  }

  async function submitDraftForReview() {
    if (!draftForm.title.trim() || !draftForm.body.trim()) { setError('Tajuk dan kandungan artikel wajib diisi.'); return; }
    setDraftBusy(true); setError(''); setFeedback('');
    const input = {
      title: draftForm.title.trim(), summary: draftForm.summary.trim(), body: draftForm.body.trim(),
      category: draftForm.category, heroImage: draftForm.heroImage.trim(), additionalImages: draftForm.additionalImages, imageCredit: imageCreditMode === 'skip' || !draftForm.imageCredit.trim() ? 'Kredit tidak dinyatakan' : draftForm.imageCredit.trim(),
      coverageDate: editingArticle?.coverageDate ?? new Date().toISOString().slice(0, 10), sources: draftForm.sources.trim(),
    };
    try {
      const ok = editingArticle
        ? await submitArticleForReview(editingArticle.id, input)
        : Boolean(await saveReport(input, 'chief-editor', true));
      if (!ok) {
        setError('Artikel tidak dihantar untuk semakan. Semak mesej backend di bahagian atas halaman.');
        return;
      }
      closeDraftForm();
      setFeedback('Artikel disimpan dalam pangkalan data editorial dan dihantar ke barisan semakan.');
    } catch {
      setError('Backend gagal menghantar artikel untuk semakan. Tiada kejayaan disahkan.');
    } finally {
      setDraftBusy(false);
    }
  }

  async function removeArticle() {
    if (!deleteTarget || !deleteReason.trim() || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const ok = await deleteArticle(deleteTarget.id, deleteReason.trim());
      if (ok) {
        setFeedback('Artikel dipadam daripada paparan; rekod dan sejarah audit dikekalkan.');
        setDeleteTarget(undefined);
        setDeleteReason('');
      } else setError('Artikel tidak dipadam. Mesej backend dipaparkan di bahagian atas halaman.');
    } catch {
      setError('Backend gagal memadam artikel. Mesej ralat dipaparkan di bahagian atas halaman.');
    } finally { setDeleteBusy(false); }
  }

  const modalCopy: Record<ModalAction, { title: string; description: string; button: string }> = {
    now: { title: 'Terbitkan sekarang?', description: 'Artikel akan disimpan dalam pangkalan data editorial dan tersedia melalui pautan awam selepas pengesahan simpanan.', button: 'Terbitkan sekarang' },
    schedule: { title: 'Jadualkan penerbitan', description: 'Artikel dijadualkan tidak akan terbit sendiri. Penjadual pelayan belum diaktifkan; editor perlu menerbitkannya secara manual.', button: 'Simpan jadual' },
    draft: { title: 'Simpan sebagai draf', description: 'Artikel tidak akan dipaparkan kepada pembaca sehingga melalui kelulusan semula.', button: 'Simpan sebagai draf' },
    archive: { title: 'Arkibkan artikel', description: 'Artikel akan disembunyikan daripada senarai dan pautan awam, tetapi rekod editorialnya dikekalkan.', button: 'Arkibkan artikel' },
    retract: { title: 'Tarik balik artikel', description: 'Tindakan ini menyembunyikan artikel awam. Alasan akan kekal dalam sejarah penerbitan.', button: 'Tarik balik artikel' },
    correct: { title: 'Tambah catatan pembetulan', description: 'Catatan ini akan muncul pada artikel bersama tarikh dan masa kemas kini.', button: 'Simpan pembetulan' },
  };

  return (
    <div className="publications-page">
      <div className="admin-panel-head"><div><h2>Publication Manager</h2><p>Cipta draf, semak, terbit, tarik balik atau arkibkan artikel.</p></div><button className="button admin-primary-button" type="button" onClick={() => { if (createOpen) closeDraftForm(); else { setEditingArticle(undefined); setImageCreditMode('fill'); setDraftForm({ title: '', summary: '', body: '', category: categories[0]?.slug ?? '', heroImage: '', additionalImages: [], imageCredit: '', sources: '' }); setCreateOpen(true); } }}><Plus size={16} /> Artikel baharu</button></div>
      {createOpen && <form ref={editorFormRef} className="admin-panel article-editor-form" onSubmit={createDraft}>
        <div className="article-editor-heading"><div><span className="eyebrow">RUANG KERJA EDITORIAL</span><h3>{editingArticle ? 'Sunting artikel' : 'Artikel baharu'}</h3><p>Lengkapkan maklumat, masukkan gambar utama dan semak pratonton sebelum simpan.</p></div><span className="article-editor-step">DRAF EDITOR</span></div>
        {error && <div className="form-inline-error" role="alert">{error}</div>}
        <div className="article-editor-grid">
          <label className="article-editor-wide">Tajuk artikel<input required maxLength={180} value={draftForm.title} onChange={(event) => setDraftForm((form) => ({ ...form, title: event.target.value }))} placeholder="Tulis tajuk yang jelas dan khusus" /></label>
          <label>Kategori<select required value={draftForm.category} onChange={(event) => setDraftForm((form) => ({ ...form, category: event.target.value }))}>{allCategories.filter((item) => item.active !== false || item.slug === draftForm.category).map((item) => <option key={item.id} value={item.slug}>{item.name}{item.active === false ? ' (tidak aktif)' : ''}</option>)}</select></label>
          <label>Kredit gambar<select value={imageCreditMode} onChange={(event) => setImageCreditMode(event.target.value as 'fill' | 'skip')}><option value="fill">Isi kredit gambar</option><option value="skip">Tidak perlu / tidak diketahui</option></select></label>
          {imageCreditMode === 'fill' && <label>Butiran kredit<input maxLength={240} value={draftForm.imageCredit} onChange={(event) => setDraftForm((form) => ({ ...form, imageCredit: event.target.value }))} placeholder="Foto: Nama jurugambar / Dokumentasi BBK" /></label>}
          <label className="article-editor-wide">Ringkasan<textarea rows={3} maxLength={320} value={draftForm.summary} onChange={(event) => setDraftForm((form) => ({ ...form, summary: event.target.value }))} placeholder="Ringkaskan berita dalam 1–2 ayat." /></label>
          <label className="article-editor-wide">Kandungan artikel<textarea className="article-editor-body" rows={12} required value={draftForm.body} onChange={(event) => setDraftForm((form) => ({ ...form, body: event.target.value }))} placeholder="Tulis isi berita. Asingkan perenggan dengan satu baris kosong." /></label>
        </div>
        <section className="article-image-uploader" aria-label="Gambar utama artikel">
          <div className="article-image-uploader-copy"><div><strong>Gambar utama artikel</strong><p>Gambar utama: JPG, PNG, WebP atau GIF · maksimum 10 MB. Kredit boleh diisi atau ditandakan tidak diketahui.</p></div><span>WAJIB UNTUK ARTIKEL BERGAMBAR</span></div>
          <div className="article-image-uploader-controls">
            <label className="article-file-picker">Pilih gambar dari komputer<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={uploadHeroImage} disabled={imageBusy || draftBusy} /></label>
            <span className="article-upload-status">{imageBusy ? 'Sedang memuat naik…' : draftForm.heroImage ? 'Gambar utama dipilih' : 'Belum ada gambar dipilih'}</span>
          </div>
          {imageUploadError && <p className="form-inline-error" role="alert">{imageUploadError}</p>}
          {draftForm.heroImage && <div className="article-image-preview"><img src={draftForm.heroImage} alt="Pratonton gambar utama artikel" /><div><strong>Pratonton gambar utama</strong><span>{imageCreditMode === 'skip' ? 'Kredit tidak dinyatakan' : draftForm.imageCredit || 'Kredit gambar belum diisi'}</span><button type="button" className="admin-secondary-button" onClick={() => setDraftForm((form) => ({ ...form, heroImage: '' }))}>Buang pilihan gambar</button></div></div>}
          <div className="article-additional-uploader">
            <div className="article-additional-uploader-head">
              <div><strong>Gambar tambahan</strong><p>Sehingga 10 gambar tambahan. Pilih beberapa gambar sekali gus; setiap gambar maksimum 10 MB.</p></div>
              <span>{draftForm.additionalImages.length}/10</span>
            </div>
            <div className="article-image-uploader-controls">
              <label className="article-file-picker">Pilih beberapa gambar<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={uploadAdditionalImages} disabled={imageBusy || draftBusy || draftForm.additionalImages.length >= 10} /></label>
              <span className="article-upload-status">{imageBusy ? 'Sedang memuat naik gambar…' : `${draftForm.additionalImages.length} daripada 10 gambar tambahan`}</span>
            </div>
            {draftForm.additionalImages.length > 0 && <div className="article-additional-image-grid">
              {draftForm.additionalImages.map((image, index) => <div className="article-additional-image-card" key={`${image}-${index}`}>
                <img src={image} alt={`Pratonton gambar tambahan ${index + 1}`} />
                <div className="article-additional-image-card-footer">
                  <strong>Gambar {index + 1}</strong>
                  <div className="article-additional-image-actions">
                    <button type="button" title="Gerak ke atas" aria-label={`Gerak gambar ${index + 1} ke atas`} disabled={imageBusy || draftBusy || index === 0} onClick={() => moveAdditionalImage(index, -1)}><ChevronUp size={15} /></button>
                    <button type="button" title="Gerak ke bawah" aria-label={`Gerak gambar ${index + 1} ke bawah`} disabled={imageBusy || draftBusy || index === draftForm.additionalImages.length - 1} onClick={() => moveAdditionalImage(index, 1)}><ChevronDown size={15} /></button>
                    <button type="button" className="remove-additional-image" disabled={imageBusy || draftBusy} onClick={() => removeAdditionalImage(index)}>Buang</button>
                  </div>
                </div>
              </div>)}
            </div>}
          </div>
          <details className="article-image-library"><summary>Atau pilih imej sedia ada dari pustaka media</summary><select value={draftForm.heroImage} onChange={(event) => setDraftForm((form) => ({ ...form, heroImage: event.target.value }))}><option value="">Pilih imej daripada pustaka…</option>{media.filter((asset) => asset.type !== 'video').map((asset) => <option key={asset.id} value={asset.url}>{asset.name} · {asset.credit}</option>)}</select></details>
        </section>
        <div className="article-editor-grid article-editor-lower"><label className="article-editor-wide">URL imej alternatif (pilihan)<input type="url" maxLength={2048} value={draftForm.heroImage && media.some((asset) => asset.url === draftForm.heroImage) ? '' : draftForm.heroImage} onChange={(event) => setDraftForm((form) => ({ ...form, heroImage: event.target.value }))} placeholder="https://…" /></label><label className="article-editor-wide">Nota sumber dalaman<textarea rows={3} value={draftForm.sources} onChange={(event) => setDraftForm((form) => ({ ...form, sources: event.target.value }))} placeholder="Catatan dan rujukan untuk kegunaan editor sahaja." /></label></div>
        <div className="admin-modal-footer article-editor-actions"><button className="button admin-primary-button" type="submit" disabled={draftBusy || imageBusy}><Files size={16} /> {draftBusy ? 'Menyimpan…' : editingArticle ? 'Simpan suntingan' : 'Simpan draf'}</button>{(!editingArticle || ['draft', 'revision'].includes(editingArticle.status)) && <button className="button review-approve-button" type="button" disabled={draftBusy || imageBusy} onClick={() => void submitDraftForReview()}>{draftBusy ? 'Menghantar…' : 'Hantar untuk semakan'}</button>}<button className="button admin-secondary-button" type="button" disabled={draftBusy || imageBusy} onClick={closeDraftForm}>Batal</button></div>
      </form>}
      <div className="publication-status-summary"><div><span>Menunggu keputusan</span><strong>{articles.filter((item) => item.status === 'pending_review').length}</strong></div><div><span>Sedia diterbitkan</span><strong>{articles.filter((item) => item.status === 'approved').length}</strong></div><div><span>Dijadualkan</span><strong>{articles.filter((item) => item.status === 'scheduled').length}</strong></div><div><span>Sedang disiarkan</span><strong>{articles.filter((item) => item.status === 'published').length}</strong></div></div>
      {feedback && <div className="admin-toast"><CheckCircle2 size={17} />{feedback}</div>}
      <section className="admin-panel publication-list-panel">
        <div className="admin-filter-bar"><div className="admin-search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari artikel atau wartawan…" /></div><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Semua status</option>{Object.entries(articleStatusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
        <div className="publication-list-head"><span>Artikel</span><span>Status & penempatan</span><span>Tindakan penerbitan</span></div>
        <div className="publication-list">{filtered.map((article) => <article className="publication-row" key={article.id}><div className="publication-article-cell"><img src={article.heroImage} alt="" /><div><div><span className="publication-category">{categories.find((category) => category.slug === article.category)?.name ?? article.category}</span></div><h3>{article.title}</h3><p>{article.reporterName} · Kemas kini {formatDate(article.updatedAt, true)}</p>{article.scheduledAt && article.status === 'scheduled' && <small><Clock size={12} /> Jadual: {formatDate(article.scheduledAt, true)}</small>}{article.status === 'retracted' && article.reviewNote && <small className="retraction-reason">Alasan: {article.reviewNote}</small>}</div></div><div className="publication-state-cell"><span className={cx('status-badge', article.status)}>{articleStatusLabels[article.status]}</span>{article.status === 'published' && <div className="placement-toggles"><button className={cx(article.lead && 'active')} disabled={placementBusy} onClick={() => void togglePlacement(article, 'lead')}><Megaphone size={13} /> Utama</button><button className={cx(article.editorPick && 'active')} disabled={placementBusy} onClick={() => void togglePlacement(article, 'editorPick')}><Star size={13} /> Pilihan</button></div>}</div><div className="publication-actions-cell"><button onClick={() => startEditing(article)}><FileEdit size={14} /> Sunting</button>{['approved', 'scheduled'].includes(article.status) && <><button className="publish-now-button" onClick={() => openModal(article, 'now')}><Send size={14} /> Terbit</button><button onClick={() => openModal(article, 'schedule')}><CalendarClock size={14} /> Jadual</button></>}{article.status === 'published' && <><Link href={`/berita/${article.slug}`} target="_blank">Lihat <ArrowRight size={14} /></Link><button onClick={() => openModal(article, 'correct')}><FileEdit size={14} /> Pembetulan</button><button onClick={() => openModal(article, 'retract')} className="danger-action"><Undo2 size={14} /> Tarik balik</button></>}{['approved', 'scheduled', 'published'].includes(article.status) && <button onClick={() => openModal(article, 'archive')}><Archive size={14} /> Arkib</button>}{!['published', 'draft'].includes(article.status) && <button onClick={() => openModal(article, 'draft')}><Files size={14} /> Draf</button>}<button type="button" className="danger-action" onClick={() => { setDeleteTarget(article); setDeleteReason(""); setError(""); }}><Trash2 size={14} /> Padam</button><button className="history-toggle" onClick={() => setExpanded(expanded === article.id ? undefined : article.id)}><History size={14} /> Sejarah {expanded === article.id ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</button></div>{expanded === article.id && <div className="publication-history"><h4><History size={15} /> Rekod perubahan</h4>{reviews.filter((review) => review.articleId === article.id).map((review) => <div key={review.id}><span>{formatDate(review.createdAt, true)}</span><strong>{review.editorName}</strong><p>{review.note}</p><small>{review.action}</small></div>)}{!reviews.some((review) => review.articleId === article.id) && <p>Belum ada rekod tindakan untuk artikel ini.</p>}</div>}</article>)}</div>
        {!filtered.length && <div className="admin-empty-state"><Files size={38} /><h3>Tiada artikel sepadan.</h3><p>Ubah carian atau penapis status.</p></div>}
        <div className="admin-table-footer"><span>{filtered.length} daripada {articles.length} artikel</span><small>Hanya artikel berstatus diterbitkan dan melepasi masa penerbitan dipaparkan kepada pembaca.</small></div>
      </section>

      {deleteTarget && <div className="admin-modal-layer" role="dialog" aria-modal="true" aria-labelledby="delete-article-title"><button type="button" className="admin-modal-backdrop" onClick={() => { if (!deleteBusy) setDeleteTarget(undefined); }} aria-label="Tutup pengesahan pemadaman" /><div className="admin-modal publication-modal"><div className="admin-modal-head"><div><span className="eyebrow">PENGURUSAN ARTIKEL</span><h2 id="delete-article-title">Padam artikel ini?</h2><p>Artikel akan disembunyikan. Rekod pangkalan data dan sejarah audit kekal untuk rujukan.</p></div><button type="button" disabled={deleteBusy} onClick={() => setDeleteTarget(undefined)}><X /></button></div><div className="publication-modal-article"><strong>{deleteTarget.title}</strong></div><label className="auth-field"><span className="auth-label">Sebab pemadaman (wajib)</span><textarea rows={4} maxLength={1000} value={deleteReason} onChange={(event) => setDeleteReason(event.target.value)} placeholder="Nyatakan sebab artikel perlu dipadam." /></label><div className="admin-modal-footer"><button type="button" className="button danger-action" disabled={deleteBusy || !deleteReason.trim()} onClick={() => void removeArticle()}>{deleteBusy ? 'Memadam…' : 'Sahkan padam'}</button><button type="button" className="button admin-secondary-button" disabled={deleteBusy} onClick={() => setDeleteTarget(undefined)}>Batal</button></div></div></div>}
      {modal && <div className="admin-modal-layer" role="dialog" aria-modal="true"><button className="admin-modal-backdrop" onClick={() => setModal(undefined)} /><div className="admin-modal publication-modal"><div className="admin-modal-head"><div><span className="eyebrow">PUBLICATION MANAGER</span><h2>{modalCopy[modal.action].title}</h2><p>{modalCopy[modal.action].description}</p></div><button onClick={() => setModal(undefined)}><X /></button></div><div className="publication-modal-article"><img src={modal.article.heroImage} alt="" /><div><strong>{modal.article.title}</strong><span>{modal.article.reporterName} · {articleStatusLabels[modal.article.status]}</span></div></div><div className="admin-modal-body">{error && <div className="form-inline-error"><AlertCircle size={16} />{error}</div>}{modal.action === 'schedule' && <label>Tarikh & masa penerbitan<input type="datetime-local" value={date} onChange={(event) => { setDate(event.target.value); setError(''); }} /></label>}{['retract', 'archive', 'draft', 'correct'].includes(modal.action) && <label>{modal.action === 'correct' ? 'Catatan pembetulan untuk pembaca' : modal.action === 'retract' ? 'Alasan penarikan balik (wajib)' : 'Catatan tindakan (pilihan)'}<textarea rows={5} value={reason} onChange={(event) => { setReason(event.target.value); setError(''); }} placeholder={modal.action === 'correct' ? 'Contoh: Tajuk dan perenggan kedua dibetulkan bagi memperjelas tarikh program…' : 'Masukkan catatan yang jelas untuk rekod audit…'} /></label>}{modal.action === 'now' && <div className="publish-confirmation-check"><CheckCircle2 size={22} /><p>Dengan menerbitkan, editor mengesahkan bahawa kandungan telah melalui semakan akhir dan sedia untuk paparan awam.</p></div>}</div><div className="admin-modal-footer"><button className="button admin-secondary-button" onClick={() => setModal(undefined)}>Batal</button><button disabled={actionBusy} className={cx('button', modal.action === 'retract' ? 'admin-danger-button' : 'admin-primary-button')} onClick={execute}>{actionBusy ? 'Menyimpan…' : modalCopy[modal.action].button}</button></div></div></div>}
    </div>
  );
}
