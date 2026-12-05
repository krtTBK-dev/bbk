'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Image as ImageIcon, LayoutTemplate, Lock, RotateCcw,
  Save, Trash2, Type, Upload, UploadCloud,
} from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { cx } from '@/lib/utils';
import {
  DEFAULT_IDENTITY, FONT_PILIHAN, IDENTITY_LIMITS, OFFICIAL_BANNER_SRC, OFFICIAL_LOGO_SRC,
  defaultIdentityStore, normalizeIdentity, readIdentityStore, writeIdentityStore,
  type IdentityConfig, type IdentityStore,
} from '@/lib/site-identity';
import { guardIdentity, publishIdentityWarning, resetIdentityWarning } from '@/lib/identity-access';
import { processImage } from '@/lib/image-processing';
import { IdentityPreview } from './identity-preview';


function masa(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function IdentityManager() {
  const { activeRole } = useNewsroom();
  const [store, setStore] = useState<IdentityStore>(() => readIdentityStore());
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [sibuk, setSibuk] = useState('');
  const logoInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);

  const isEditor = activeRole === 'editor';
  const reload = useCallback(() => setStore(readIdentityStore()), []);
  useEffect(reload, [reload]);

  const draft = store.draft.config;
  const published = store.published.config;
  const kotor = JSON.stringify(draft) !== JSON.stringify(published);

  function say(kind: 'ok' | 'err', text: string) {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 5000);
  }

  function commit(action: Parameters<typeof guardIdentity>[1], mutate: (c: IdentityStore) => IdentityStore) {
    try {
      guardIdentity(activeRole, action);
    } catch (error) {
      say('err', error instanceof Error ? error.message : 'Tindakan ditolak.');
      return;
    }
    setStore((current) => {
      const next = mutate(current);
      try {
        writeIdentityStore(next);
      } catch (error) {
        const penuh = error instanceof DOMException && (error.name === 'QuotaExceededError' || error.code === 22);
        say('err', penuh
          ? 'Storan pelayar penuh. Gunakan imej yang lebih kecil atau pulihkan tetapan asal.'
          : 'Perubahan tidak dapat disimpan.');
      }
      return next;
    });
  }

  function patchConfig(action: Parameters<typeof guardIdentity>[1], patch: Partial<IdentityConfig>) {
    commit(action, (current) => ({
      ...current,
      draft: { ...current.draft, config: normalizeIdentity({ ...current.draft.config, ...patch }) },
    }));
  }

  function patchLogo(patch: Partial<IdentityConfig['logo']>) {
    commit('edit-style', (current) => ({
      ...current,
      draft: { ...current.draft, config: normalizeIdentity({ ...current.draft.config, logo: { ...current.draft.config.logo, ...patch } }) },
    }));
  }
  function patchBanner(patch: Partial<IdentityConfig['banner']>) {
    commit('edit-style', (current) => ({
      ...current,
      draft: { ...current.draft, config: normalizeIdentity({ ...current.draft.config, banner: { ...current.draft.config.banner, ...patch } }) },
    }));
  }
  function patchMasthead(patch: Partial<IdentityConfig['masthead']>) {
    commit('edit-style', (current) => ({
      ...current,
      draft: { ...current.draft, config: normalizeIdentity({ ...current.draft.config, masthead: { ...current.draft.config.masthead, ...patch } }) },
    }));
  }
  function patchSlogan(patch: Partial<IdentityConfig['slogan']>) {
    commit('edit-style', (current) => ({
      ...current,
      draft: { ...current.draft, config: normalizeIdentity({ ...current.draft.config, slogan: { ...current.draft.config.slogan, ...patch } }) },
    }));
  }

  async function naikImej(jenis: 'logo' | 'banner', file: File) {
    setSibuk(jenis);
    try {
      guardIdentity(activeRole, jenis === 'logo' ? 'upload-logo' : 'upload-banner');
      const hasil = jenis === 'logo'
        ? await processImage(file, 700, true)     // logo: kekalkan ketelusan
        : await processImage(file, 1800, false);  // banner: JPEG/WebP
      if (jenis === 'logo') {
        patchLogo({ src: hasil.dataUrl, fileName: hasil.fileName });
        say('ok', `Logo baharu dimuatkan (${hasil.width}×${hasil.height}, ${Math.round(hasil.bytes / 1024)} KB). Tekan "Terbitkan Perubahan" untuk pembaca.`);
      } else {
        patchBanner({ src: hasil.dataUrl, fileName: hasil.fileName });
        say('ok', `Banner baharu dimuatkan (${hasil.width}×${hasil.height}, ${Math.round(hasil.bytes / 1024)} KB). Tekan "Terbitkan Perubahan" untuk pembaca.`);
      }
    } catch (error) {
      say('err', error instanceof Error ? error.message : 'Imej gagal diproses.');
    } finally {
      setSibuk('');
      if (logoInput.current) logoInput.current.value = '';
      if (bannerInput.current) bannerInput.current.value = '';
    }
  }

  function simpanDraf() {
    commit('save-draft', (current) => ({ ...current, draft: { ...current.draft, savedAt: new Date().toISOString() } }));
    say('ok', 'Draf disimpan pada peranti ini. Pembaca belum melihat perubahan.');
  }

  function terbit() {
    if (!window.confirm(publishIdentityWarning())) return;
    commit('publish', (current) => {
      const stamp = new Date().toISOString();
      return {
        draft: { ...current.draft, savedAt: stamp, publishedAt: stamp },
        published: { config: current.draft.config, savedAt: stamp, publishedAt: stamp },
      };
    });
    say('ok', 'Perubahan header diterbitkan. Pembaca kini melihat versi baharu.');
  }

  function pulih() {
    if (!window.confirm(resetIdentityWarning())) return;
    commit('reset', (current) => ({ ...current, draft: { ...current.draft, config: normalizeIdentity(DEFAULT_IDENTITY) } }));
    say('ok', 'Tetapan asal dipulihkan dalam DRAF. Tekan "Terbitkan Perubahan" untuk menggunakannya.');
  }

  if (!isEditor) {
    return (
      <section className="admin-panel hpm-locked">
        <Lock size={26} />
        <h2>Modul terhad kepada KETUA EDITOR</h2>
        <p>Peranan semasa bukan editor. Pengurus Header &amp; Identiti Laman tidak boleh dibuka.</p>
      </section>
    );
  }

  return (
    <div className="idm">
      {/* ---- Kepala ---- */}
      <section className="admin-panel idm-head">
        <div>
          <span className="idm-kicker"><LayoutTemplate size={15} /> PENGURUS HEADER &amp; IDENTITI LAMAN</span>
          <h2>Logo, Banner, Masthead &amp; Slogan</h2>
          <p>
            Mengurus <strong>kawasan masthead sahaja</strong>. Bar hijau paling atas, navigasi kategori
            bergerak, footer, susun atur muka hadapan dan halaman lain <strong>tidak</strong> boleh diubah dari sini.
          </p>
        </div>
        <div className="idm-status">
          <span className={cx('hpm-pill', kotor ? 'draft' : 'clean')}>
            {kotor ? <><AlertTriangle size={13} /> Draf belum diterbitkan</> : <><CheckCircle2 size={13} /> Selaras dengan terbitan</>}
          </span>
          <small>Terbit terakhir: {masa(store.published.publishedAt)}</small>
          <small>Draf disimpan: {masa(store.draft.savedAt)}</small>
        </div>
      </section>

      {notice && (
        <div className={cx('hpm-notice', notice.kind)}>
          {notice.kind === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* ---- Tindakan utama ---- */}
      <section className="admin-panel hpm-actions">
        <button className="button button-primary" onClick={terbit} disabled={!kotor}>
          <UploadCloud size={16} /> Terbitkan Perubahan
        </button>
        <button className="button hpm-btn-outline" onClick={simpanDraf}>
          <Save size={16} /> Simpan Draf
        </button>
        <button className="button hpm-btn-outline" onClick={() => {
          document.querySelector('.idm-preview')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }}>
          <ImageIcon size={16} /> Pratonton
        </button>
        <button className="button hpm-btn-danger" onClick={pulih}>
          <RotateCcw size={16} /> Pulihkan Tetapan Asal
        </button>
      </section>

      <div className="idm-grid">
        {/* ================= LOGO ================= */}
        <section className="admin-panel idm-card">
          <div className="idm-card-head"><h3><ImageIcon size={15} /> Logo</h3><span className="idm-tag">Nisbah aspek dikekalkan</span></div>
          <div className="idm-current">
            <img src={draft.logo.src} alt="Pratonton logo semasa" />
            <div>
              <strong>{draft.logo.fileName}</strong>
              <small>{draft.logo.src.startsWith('data:') ? 'Imej dimuat naik' : 'Fail rasmi projek'}</small>
            </div>
          </div>
          <div className="idm-upload-row">
            <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) naikImej('logo', f); }} hidden />
            <button className="button button-primary idm-btn-sm" onClick={() => logoInput.current?.click()} disabled={sibuk === 'logo'}>
              <Upload size={15} /> {sibuk === 'logo' ? 'Memproses…' : 'Muat naik logo baharu'}
            </button>
            {draft.logo.src !== OFFICIAL_LOGO_SRC && (
              <button className="button hpm-btn-outline idm-btn-sm" onClick={() => patchLogo({ src: OFFICIAL_LOGO_SRC, fileName: 'bbk-logo-merah-transparent.png' })}>
                <RotateCcw size={14} /> Guna logo rasmi
              </button>
            )}
          </div>
          <p className="idm-note">Logo rasmi BBK tidak dilukis semula dan warnanya tidak diubah. Fail dimampatkan dalam pelayar supaya muat naik kekal selepas refresh.</p>

          <label className="idm-check"><input type="checkbox" checked={draft.logo.visible} onChange={(e) => patchLogo({ visible: e.target.checked })} /> Paparkan logo</label>
          <label className="hpm-field">Latar putih di belakang logo
            <input type="range" min={0} max={100} step={5} value={draft.logo.plate} onChange={(e) => patchLogo({ plate: Number(e.target.value) })} />
            <small>{draft.logo.plate === 0
              ? '0% — logo telus, tiada kotak putih (logo terapung di atas banner)'
              : draft.logo.plate === 100
                ? '100% — putih pejal, meniru rupa logo asal (lalai)'
                : `${draft.logo.plate}% putih di belakang logo`}</small>
          </label>
          <p className="idm-note">Logo rasmi ialah PNG berlatar lutsinar. Logo asal (versi JPG) berlatarkan putih — naikkan ke 100% untuk rupa yang sama seperti fail asal.</p>

          <div className="idm-row">
            <label className="hpm-field">Tinggi logo — desktop
              <input type="range" min={IDENTITY_LIMITS.logoHeightDesktop[0]} max={IDENTITY_LIMITS.logoHeightDesktop[1]} value={draft.logo.heightDesktop} onChange={(e) => patchLogo({ heightDesktop: Number(e.target.value) })} />
              <small>{draft.logo.heightDesktop} px</small>
            </label>
            <label className="hpm-field">Tinggi logo — mudah alih
              <input type="range" min={IDENTITY_LIMITS.logoHeightMobile[0]} max={IDENTITY_LIMITS.logoHeightMobile[1]} value={draft.logo.heightMobile} onChange={(e) => patchLogo({ heightMobile: Number(e.target.value) })} />
              <small>{draft.logo.heightMobile} px</small>
            </label>
          </div>
          <label className="hpm-field">Jarak logo daripada tulisan
            <input type="range" min={IDENTITY_LIMITS.logoGap[0]} max={IDENTITY_LIMITS.logoGap[1]} value={draft.logo.gap} onChange={(e) => patchLogo({ gap: Number(e.target.value) })} />
            <small>{draft.logo.gap} px</small>
          </label>
        </section>

        {/* ================= BANNER ================= */}
        <section className="admin-panel idm-card">
          <div className="idm-card-head"><h3><ImageIcon size={15} /> Banner / Artwork Header</h3><span className="idm-tag">Bahagian kanan masthead</span></div>
          <div className="idm-banner-thumb">
            <img src={draft.banner.src} alt="Pratonton banner" style={{ objectPosition: `${draft.banner.focusX}% ${draft.banner.focusY}%` }} />
            <span>{draft.banner.src.startsWith('data:') ? 'Imej dimuat naik' : 'Ilustrasi asal projek'}</span>
          </div>
          <div className="idm-upload-row">
            <input ref={bannerInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) naikImej('banner', f); }} hidden />
            <button className="button button-primary idm-btn-sm" onClick={() => bannerInput.current?.click()} disabled={sibuk === 'banner'}>
              <Upload size={15} /> {sibuk === 'banner' ? 'Memproses…' : 'Muat naik banner baharu'}
            </button>
            {draft.banner.src !== OFFICIAL_BANNER_SRC && (
              <button className="button hpm-btn-outline idm-btn-sm" onClick={() => patchBanner({ src: OFFICIAL_BANNER_SRC, fileName: 'bukit-kepayang-masthead.jpg' })}>
                <Trash2 size={14} /> Guna banner asal
              </button>
            )}
          </div>
          <p className="idm-note">Imej dimampatkan sebelum disimpan. Tiada imej sementara digunakan — apa yang dimuat naik itulah yang diterbitkan.</p>

          <label className="idm-check"><input type="checkbox" checked={draft.banner.visible} onChange={(e) => patchBanner({ visible: e.target.checked })} /> Paparkan banner</label>

          <div className="idm-row">
            <label className="hpm-field">Fokus mendatar
              <input type="range" min={0} max={100} value={draft.banner.focusX} onChange={(e) => patchBanner({ focusX: Number(e.target.value) })} />
              <small>{draft.banner.focusX}%</small>
            </label>
            <label className="hpm-field">Fokus menegak
              <input type="range" min={0} max={100} value={draft.banner.focusY} onChange={(e) => patchBanner({ focusY: Number(e.target.value) })} />
              <small>{draft.banner.focusY}%</small>
            </label>
          </div>
          <div className="idm-row">
            <label className="hpm-field">Lebar — desktop
              <input type="range" min={IDENTITY_LIMITS.bannerWidthDesktop[0]} max={IDENTITY_LIMITS.bannerWidthDesktop[1]} value={draft.banner.widthDesktop} onChange={(e) => patchBanner({ widthDesktop: Number(e.target.value) })} />
              <small>{draft.banner.widthDesktop}%</small>
            </label>
            <label className="hpm-field">Lebar — mudah alih
              <input type="range" min={IDENTITY_LIMITS.bannerWidthMobile[0]} max={IDENTITY_LIMITS.bannerWidthMobile[1]} value={draft.banner.widthMobile} onChange={(e) => patchBanner({ widthMobile: Number(e.target.value) })} />
              <small>{draft.banner.widthMobile}%</small>
            </label>
          </div>
          <div className="idm-row">
            <label className="hpm-field">Ketinggian minimum masthead — desktop
              <input type="range" min={IDENTITY_LIMITS.bannerHeightDesktop[0]} max={IDENTITY_LIMITS.bannerHeightDesktop[1]} step={4} value={draft.banner.heightDesktop} onChange={(e) => patchBanner({ heightDesktop: Number(e.target.value) })} />
              <small>{draft.banner.heightDesktop === 0 ? 'Automatik (ikut kandungan)' : `${draft.banner.heightDesktop} px`}</small>
            </label>
            <label className="hpm-field">Ketinggian minimum — mudah alih
              <input type="range" min={IDENTITY_LIMITS.bannerHeightMobile[0]} max={IDENTITY_LIMITS.bannerHeightMobile[1]} step={4} value={draft.banner.heightMobile} onChange={(e) => patchBanner({ heightMobile: Number(e.target.value) })} />
              <small>{draft.banner.heightMobile === 0 ? 'Automatik' : `${draft.banner.heightMobile} px`}</small>
            </label>
          </div>
          <label className="hpm-field">Kelegapan banner
            <input type="range" min={IDENTITY_LIMITS.bannerOpacity[0]} max={IDENTITY_LIMITS.bannerOpacity[1]} value={draft.banner.opacity} onChange={(e) => patchBanner({ opacity: Number(e.target.value) })} />
            <small>{draft.banner.opacity}%</small>
          </label>
        </section>

        {/* ================= MASTHEAD ================= */}
        <section className="admin-panel idm-card">
          <div className="idm-card-head"><h3><Type size={15} /> Tulisan Masthead</h3><span className="idm-tag">Satu saiz untuk ketiga-tiga perkataan</span></div>
          <div className="idm-wordmark-sample" style={{ color: draft.masthead.color, fontWeight: 800, letterSpacing: `${draft.masthead.letterSpacing}em` }}>
            BERITA BUKIT KEPAYANG
          </div>
          <p className="idm-note idm-warn">
            <AlertTriangle size={13} /> BERITA, BUKIT dan KEPAYANG sentiasa menggunakan saiz, fon dan ketebalan yang
            SAMA. Modul ini tidak membenarkan perkataan BERITA dikecilkan secara berasingan.
          </p>

          <div className="idm-row">
            <label className="hpm-field">Saiz tulisan — desktop
              <input type="range" min={IDENTITY_LIMITS.mastheadSizeDesktop[0]} max={IDENTITY_LIMITS.mastheadSizeDesktop[1]} step={0.05} value={draft.masthead.sizeDesktop} onChange={(e) => patchMasthead({ sizeDesktop: Number(e.target.value) })} />
              <small>{draft.masthead.sizeDesktop} rem</small>
            </label>
            <label className="hpm-field">Saiz tulisan — mudah alih
              <input type="range" min={IDENTITY_LIMITS.mastheadSizeMobile[0]} max={IDENTITY_LIMITS.mastheadSizeMobile[1]} step={0.01} value={draft.masthead.sizeMobile} onChange={(e) => patchMasthead({ sizeMobile: Number(e.target.value) })} />
              <small>{draft.masthead.sizeMobile} rem</small>
            </label>
          </div>

          <div className="idm-row">
            <label className="hpm-field">Ketebalan fon
              <select value={draft.masthead.weight} onChange={(e) => patchMasthead({ weight: Number(e.target.value) as 400 })}>
                <option value={400}>400 — biasa</option>
                <option value={600}>600 — separuh tebal</option>
                <option value={700}>700 — bold</option>
                <option value={800}>800 — tebal penuh (asal)</option>
                <option value={900}>900 — paling tebal</option>
              </select>
              <small>Ketiga-tiga perkataan BERITA BUKIT KEPAYANG sentiasa sama berat — tidak boleh berbeza.</small>
            </label>

            <label className="hpm-field">Keluarga fon — 20 pilihan
              <select value={draft.masthead.fontFamily} onChange={(e) => patchMasthead({ fontFamily: e.target.value as IdentityConfig['masthead']['fontFamily'] })}>
                {['Jenama', 'Tebal & tajuk', 'Sempit', 'Moden & bersih', 'Serif'].map((k) => (
                  <optgroup key={k} label={k}>
                    {FONT_PILIHAN.filter((f) => f.kumpulan === k).map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <small>Setiap fon ialah fail sebenar dalam projek — rupa berbeza pada telefon dan komputer.</small>
            </label>
          </div>

          <label className="hpm-field">Jarak huruf
            <input type="range" min={IDENTITY_LIMITS.mastheadLetterSpacing[0]} max={IDENTITY_LIMITS.mastheadLetterSpacing[1]} step={0.002} value={draft.masthead.letterSpacing} onChange={(e) => patchMasthead({ letterSpacing: Number(e.target.value) })} />
            <small>{draft.masthead.letterSpacing} em</small>
          </label>

          <div className="idm-row">
            <label className="hpm-field">Warna tulisan
              <div className="idm-color">
                <input type="color" value={draft.masthead.color} onChange={(e) => patchMasthead({ color: e.target.value })} />
                <input type="text" value={draft.masthead.color} maxLength={7} onChange={(e) => patchMasthead({ color: e.target.value })} />
              </div>
            </label>
            <label className="hpm-field">Penjajaran
              <select value={draft.masthead.align} onChange={(e) => patchMasthead({ align: e.target.value as 'left' | 'center' })}>
                <option value="left">Kiri (asal)</option>
                <option value="center">Tengah</option>
              </select>
            </label>
          </div>

          <label className="hpm-field">Plat latar belakang tulisan (pilihan)
            <input type="range" min={0} max={100} step={5} value={draft.masthead.plate} onChange={(e) => patchMasthead({ plate: Number(e.target.value) })} />
            <small>{draft.masthead.plate === 0 ? '0% — tiada plat, imej banner bersih sepenuhnya (lalai)' : `${draft.masthead.plate}% putih di belakang tulisan`}</small>
          </label>
          <p className="idm-note">Naikkan nilai ini HANYA jika gambar banner gelap dan tulisan sukar dibaca. Ia tidak mengubah imej — hanya meletakkan lapisan putih di belakang teks.</p>
        </section>

        {/* ================= SLOGAN ================= */}
        <section className="admin-panel idm-card">
          <div className="idm-card-head"><h3><Type size={15} /> Slogan</h3><span className="idm-tag">Teks tidak boleh diubah</span></div>
          <div className="idm-slogan-sample" style={{ color: draft.slogan.color, fontStyle: draft.slogan.italic ? 'italic' : 'normal' }}>
            Berita Kita. Cerita Kita. Komuniti Kita.
          </div>
          <p className="idm-note">Teks slogan dikunci: “Berita Kita. Cerita Kita. Komuniti Kita.” Hanya saiz, warna dan gaya italic boleh diubah — teks tidak boleh dibuang secara automatik.</p>

          <label className="idm-check"><input type="checkbox" checked={draft.slogan.visible} onChange={(e) => patchSlogan({ visible: e.target.checked })} /> Paparkan slogan</label>
          <label className="idm-check"><input type="checkbox" checked={draft.slogan.italic} onChange={(e) => patchSlogan({ italic: e.target.checked })} /> Gaya italic</label>

          <div className="idm-row">
            <label className="hpm-field">Saiz — desktop
              <input type="range" min={IDENTITY_LIMITS.sloganSizeDesktop[0]} max={IDENTITY_LIMITS.sloganSizeDesktop[1]} step={0.01} value={draft.slogan.sizeDesktop} onChange={(e) => patchSlogan({ sizeDesktop: Number(e.target.value) })} />
              <small>{draft.slogan.sizeDesktop} rem</small>
            </label>
            <label className="hpm-field">Saiz — mudah alih
              <input type="range" min={IDENTITY_LIMITS.sloganSizeMobile[0]} max={IDENTITY_LIMITS.sloganSizeMobile[1]} step={0.01} value={draft.slogan.sizeMobile} onChange={(e) => patchSlogan({ sizeMobile: Number(e.target.value) })} />
              <small>{draft.slogan.sizeMobile} rem</small>
            </label>
          </div>
          <label className="hpm-field">Warna slogan
            <div className="idm-color">
              <input type="color" value={draft.slogan.color} onChange={(e) => patchSlogan({ color: e.target.value })} />
              <input type="text" value={draft.slogan.color} maxLength={7} onChange={(e) => patchSlogan({ color: e.target.value })} />
            </div>
          </label>
        </section>
      </div>

      {/* ================= PRATONTON ================= */}
      <section className="admin-panel idm-preview">
        <div className="idm-card-head">
          <h3><ImageIcon size={15} /> Pratonton Header Sebenar</h3>
          <span className="idm-tag">Draf — pembaca belum melihat ini</span>
        </div>
        <IdentityPreview config={draft} />
      </section>

      <p className="hpm-lock-note">
        <Lock size={13} /> Modul ini tidak boleh mengubah kod, CSS, bar hijau atas, navigasi bergerak, footer atau halaman lain.
      </p>
    </div>
  );
}
