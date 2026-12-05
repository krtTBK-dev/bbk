'use client';

/**
 * PENGURUS HEADER & IDENTITI LAMAN — lapisan data
 * ===============================================
 * Mengurus HANYA kawasan masthead: logo, banner/artwork, tulisan
 * BERITA BUKIT KEPAYANG dan slogan.
 *
 * TIDAK disentuh (syarat kritikal editor):
 *   - utility-bar hijau (tarikh, edisi, Tentang Kami, Hubungi editor, Newsroom)
 *   - navigasi kategori bergerak (CategoryTicker)
 *   - struktur navigasi, footer, halaman lain, Homepage Visual Manager
 *
 * Corak sama seperti Homepage Visual Manager: dua salinan (`draft` dan
 * `published`). Header pembaca hanya membaca `published`.
 */

/**
 * KUNCI BAHARU (Pusingan 41).
 * ---------------------------------
 * Pusingan 40 mengubah lebar banner lalai daripada 50% kepada 100%. Tetapi
 * pelayar yang pernah menyimpan konfigurasi lama masih memakai 50% — jadi
 * banner kekal terbahagi dua walaupun kod sudah dibetulkan. Menukar lalai
 * TIDAK mencukupi; data tersimpan mesti diasingkan.
 *
 * Dengan menaikkan versi kunci, konfigurasi lama diabaikan dan nilai lalai
 * baharu (banner 100%) digunakan. Tiada artikel atau data editorial terjejas —
 * ini hanya konfigurasi header.
 */
export const IDENTITY_KEY = 'bbk-site-identity-v2';
export const IDENTITY_EVENT = 'bbk-site-identity-change';

export interface IdentityLogo {
  /** Data URL imej rasmi (lalai: fail logo rasmi dalam projek). */
  src: string;
  /** Nama fail asal, untuk rujukan editor. */
  fileName: string;
  /** Tinggi paparan (px). Lebar dikira automatik — nisbah aspek dikekalkan. */
  heightDesktop: number;
  heightMobile: number;
  /** Jarak logo daripada tepi kiri/kanan gubahan. */
  gap: number;
  /** Papar atau sembunyi logo (tulisan masthead kekal). */
  visible: boolean;
  /**
   * Kelegapan latar putih DI BELAKANG logo (0–100).
   * Lalai 100 = putih pejal, meniru rupa logo asal (fail JPG berlatarkan
   * putih). Logo BBK ialah PNG berlatar lutsinar, jadi tanpa plat ini ia
   * kelihatan "terapung". Editor boleh turunkan ke 0% jika mahu logo
   * telus di atas banner.
   */
  plate: number;
}

export interface IdentityBanner {
  /** Imej artwork/banner. */
  src: string;
  fileName: string;
  visible: boolean;
  /** Kedudukan fokus imej (%) — menggantikan `background-position`. */
  focusX: number;
  focusY: number;
  /** Lebar kawasan banner pada desktop / mudah alih (%). */
  widthDesktop: number;
  widthMobile: number;
  /** Ketinggian minimum masthead (px). */
  heightDesktop: number;
  heightMobile: number;
  opacity: number;
}

export interface IdentityMasthead {
  /** Saiz tulisan dalam rem — desktop & mudah alih berasingan. */
  sizeDesktop: number;
  sizeMobile: number;
  weight: 400 | 600 | 700 | 800 | 900;
  /** Jarak huruf dalam em. */
  letterSpacing: number;
  color: string;
  align: 'left' | 'center';
  /**
   * Kelegapan plat putih DI BELAKANG tulisan masthead (0–100).
   * Lalai 0 = TIADA plat, tiada efek — imej banner kekal bersih sepenuhnya
   * (arahan editor Pusingan 39/40). Editor boleh naikkan jika gambar gelap
   * dan tulisan sukar dibaca.
   */
  plate: number;
  /** Nama fon daripada senarai yang dibenarkan (bukan muat naik fon). */
  fontFamily: MastheadFontId;
}

export interface IdentitySlogan {
  sizeDesktop: number;
  sizeMobile: number;
  color: string;
  visible: boolean;
  italic: boolean;
}

export interface IdentityConfig {
  logo: IdentityLogo;
  banner: IdentityBanner;
  masthead: IdentityMasthead;
  slogan: IdentitySlogan;
}

export interface IdentitySnapshot {
  config: IdentityConfig;
  savedAt: string | null;
  publishedAt: string | null;
}

export interface IdentityStore {
  draft: IdentitySnapshot;
  published: IdentitySnapshot;
}

/** Logo rasmi projek — TIDAK dilukis semula, TIDAK diwarnakan semula. */
export const OFFICIAL_LOGO_SRC = '/brand/bbk-logo-merah-transparent.png';
export const OFFICIAL_BANNER_SRC = '/brand/bukit-kepayang-masthead.jpg';

export const DEFAULT_IDENTITY: IdentityConfig = {
  logo: {
    src: OFFICIAL_LOGO_SRC,
    fileName: 'bbk-logo-merah-transparent.png',
    heightDesktop: 92,
    heightMobile: 56,
    gap: 12,
    visible: true,
    plate: 100,
  },
  banner: {
    src: OFFICIAL_BANNER_SRC,
    fileName: 'bukit-kepayang-masthead.jpg',
    visible: true,
    focusX: 72,
    focusY: 40,
    /*
     * ARAHAN EDITOR (Pusingan 40): banner meliputi SELURUH lebar masthead.
     * Sebelum ini 50% (desktop) / 44% (mudah alih) — separuh kiri kekal
     * putih, jadi gambar hanya menutup separuh kawasan. Kini 100%.
     * Teks masthead kekal boleh dibaca kerana banner diletakkan DI BELAKANG
     * gubahan (z-index), bukan di sebelahnya.
     */
    widthDesktop: 100,
    widthMobile: 100,
    heightDesktop: 0,   // 0 = ikut kandungan (lalai asal)
    heightMobile: 0,
    opacity: 100,
  },
  masthead: {
    sizeDesktop: 2.75,
    sizeMobile: 1.05,
    weight: 800,
    letterSpacing: -0.018,
    color: '#01301E',
    align: 'left',
    plate: 0,
    fontFamily: 'brand',
  },
  slogan: {
    sizeDesktop: 0.8125,
    sizeMobile: 0.66,
    color: '#01301E',
    visible: true,
    italic: true,
  },
};

/** Had selamat — menghalang editor memusnahkan susun atur secara tak sengaja. */
export const IDENTITY_LIMITS = {
  logoHeightDesktop: [40, 160] as [number, number],
  logoHeightMobile: [28, 110] as [number, number],
  logoGap: [0, 48] as [number, number],
  bannerWidthDesktop: [20, 100] as [number, number],
  bannerWidthMobile: [0, 100] as [number, number],
  bannerHeightDesktop: [0, 220] as [number, number],
  bannerHeightMobile: [0, 180] as [number, number],
  bannerOpacity: [10, 100] as [number, number],
  mastheadSizeDesktop: [1.2, 4.2] as [number, number],
  mastheadSizeMobile: [0.7, 2.0] as [number, number],
  mastheadLetterSpacing: [-0.05, 0.3] as [number, number],
  sloganSizeDesktop: [0.5, 1.4] as [number, number],
  sloganSizeMobile: [0.45, 1.1] as [number, number],
};

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, num));
}

function safeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function safeSrc(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || value.length < 8) return fallback;
  /* Hanya data URL imej atau laluan dalaman — tiada URL luar (XSS/jejak). */
  if (value.startsWith('data:image/') || value.startsWith('/')) return value;
  return fallback;
}

export function normalizeIdentity(raw: unknown): IdentityConfig {
  const data = (raw ?? {}) as Partial<IdentityConfig>;
  const d = DEFAULT_IDENTITY;
  const logo = (data.logo ?? {}) as Partial<IdentityLogo>;
  const banner = (data.banner ?? {}) as Partial<IdentityBanner>;
  const masthead = (data.masthead ?? {}) as Partial<IdentityMasthead>;
  const slogan = (data.slogan ?? {}) as Partial<IdentitySlogan>;

  return {
    logo: {
      src: safeSrc(logo.src, d.logo.src),
      fileName: typeof logo.fileName === 'string' ? logo.fileName.slice(0, 120) : d.logo.fileName,
      heightDesktop: clampNum(logo.heightDesktop, ...IDENTITY_LIMITS.logoHeightDesktop, d.logo.heightDesktop),
      heightMobile: clampNum(logo.heightMobile, ...IDENTITY_LIMITS.logoHeightMobile, d.logo.heightMobile),
      gap: clampNum(logo.gap, ...IDENTITY_LIMITS.logoGap, d.logo.gap),
      visible: logo.visible !== false,
      plate: clampNum(logo.plate, 0, 100, d.logo.plate),
    },
    banner: {
      src: safeSrc(banner.src, d.banner.src),
      fileName: typeof banner.fileName === 'string' ? banner.fileName.slice(0, 120) : d.banner.fileName,
      visible: banner.visible !== false,
      focusX: clampNum(banner.focusX, 0, 100, d.banner.focusX),
      focusY: clampNum(banner.focusY, 0, 100, d.banner.focusY),
      widthDesktop: clampNum(banner.widthDesktop, ...IDENTITY_LIMITS.bannerWidthDesktop, d.banner.widthDesktop),
      widthMobile: clampNum(banner.widthMobile, ...IDENTITY_LIMITS.bannerWidthMobile, d.banner.widthMobile),
      heightDesktop: clampNum(banner.heightDesktop, ...IDENTITY_LIMITS.bannerHeightDesktop, d.banner.heightDesktop),
      heightMobile: clampNum(banner.heightMobile, ...IDENTITY_LIMITS.bannerHeightMobile, d.banner.heightMobile),
      opacity: clampNum(banner.opacity, ...IDENTITY_LIMITS.bannerOpacity, d.banner.opacity),
    },
    masthead: {
      sizeDesktop: clampNum(masthead.sizeDesktop, ...IDENTITY_LIMITS.mastheadSizeDesktop, d.masthead.sizeDesktop),
      sizeMobile: clampNum(masthead.sizeMobile, ...IDENTITY_LIMITS.mastheadSizeMobile, d.masthead.sizeMobile),
      weight: ([400, 600, 700, 800, 900] as const).includes(masthead.weight as 400)
        ? (masthead.weight as 400 | 600 | 700 | 800 | 900)
        : d.masthead.weight,
      letterSpacing: clampNum(masthead.letterSpacing, ...IDENTITY_LIMITS.mastheadLetterSpacing, d.masthead.letterSpacing),
      color: safeColor(masthead.color, d.masthead.color),
      align: masthead.align === 'center' ? 'center' : 'left',
      plate: clampNum(masthead.plate, 0, 100, d.masthead.plate),
      fontFamily: Object.prototype.hasOwnProperty.call(FONT_STACK, masthead.fontFamily as string)
        ? (masthead.fontFamily as MastheadFontId)
        : d.masthead.fontFamily,
    },
    slogan: {
      sizeDesktop: clampNum(slogan.sizeDesktop, ...IDENTITY_LIMITS.sloganSizeDesktop, d.slogan.sizeDesktop),
      sizeMobile: clampNum(slogan.sizeMobile, ...IDENTITY_LIMITS.sloganSizeMobile, d.slogan.sizeMobile),
      color: safeColor(slogan.color, d.slogan.color),
      visible: slogan.visible !== false,
      italic: slogan.italic !== false,
    },
  };
}

function blankSnapshot(): IdentitySnapshot {
  return { config: structuredCloneSafe(DEFAULT_IDENTITY), savedAt: null, publishedAt: null };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function defaultIdentityStore(): IdentityStore {
  return { draft: blankSnapshot(), published: blankSnapshot() };
}

export function readIdentityStore(): IdentityStore {
  if (typeof window === 'undefined') return defaultIdentityStore();
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY);
    if (!raw) return defaultIdentityStore();
    const parsed = JSON.parse(raw) as Partial<IdentityStore>;
    return {
      draft: {
        config: normalizeIdentity(parsed.draft?.config),
        savedAt: typeof parsed.draft?.savedAt === 'string' ? parsed.draft.savedAt : null,
        publishedAt: typeof parsed.draft?.publishedAt === 'string' ? parsed.draft.publishedAt : null,
      },
      published: {
        config: normalizeIdentity(parsed.published?.config),
        savedAt: typeof parsed.published?.savedAt === 'string' ? parsed.published.savedAt : null,
        publishedAt: typeof parsed.published?.publishedAt === 'string' ? parsed.published.publishedAt : null,
      },
    };
  } catch {
    return defaultIdentityStore();
  }
}

export function writeIdentityStore(store: IdentityStore) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(IDENTITY_KEY, JSON.stringify(store));
  window.dispatchEvent(new CustomEvent(IDENTITY_EVENT));
}

/** Nama fon sebenar untuk setiap pilihan (bukan muat naik fon baharu). */
/**
 * 20 KELUARGA FON MASTHEAD (Pusingan 42).
 * ---------------------------------------
 * Setiap fon dimuat turun sebagai fail .woff2 sebenar ke
 * `public/fonts/masthead/` dan didaftarkan dalam `app/font-masthead.css`.
 * Kita TIDAK menggunakan nama fon sistem seperti "Impact" atau
 * "Arial Black" kerana fon itu tidak wujud pada setiap peranti — pilihan
 * akan nampak sama sahaja. Dengan fail terbina, editor benar-benar
 * mendapat 20 rupa berbeza pada telefon dan komputer.
 *
 * Semua berat ialah BOLD 700 (fon satu-berat seperti Anton/Bebas Neue
 * memang hanya mempunyai satu berat tebal).
 */
export type MastheadFontId =
  | 'brand' | 'anton' | 'oswald' | 'fjalla-one' | 'archivo-black'
  | 'bebas-neue' | 'teko' | 'saira-condensed' | 'barlow-condensed'
  | 'big-shoulders-display' | 'poppins' | 'montserrat' | 'raleway'
  | 'work-sans' | 'dm-sans' | 'playfair-display' | 'libre-baskerville'
  | 'merriweather' | 'lora' | 'cinzel' | 'abril-fatface';

export const FONT_STACK: Record<MastheadFontId, string> = {
  brand: "var(--font-brand), 'Inter BBK', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
  anton: "'BBK Anton', 'Anton', Impact, sans-serif",
  oswald: "'BBK Oswald', 'Oswald', 'Arial Narrow', sans-serif",
  'fjalla-one': "'BBK Fjalla One', 'Fjalla One', Impact, sans-serif",
  'archivo-black': "'BBK Archivo Black', 'Archivo Black', 'Arial Black', sans-serif",
  'bebas-neue': "'BBK Bebas Neue', 'Bebas Neue', Impact, sans-serif",
  teko: "'BBK Teko', 'Teko', 'Arial Narrow', sans-serif",
  'saira-condensed': "'BBK Saira Condensed', 'Saira Condensed', 'Arial Narrow', sans-serif",
  'barlow-condensed': "'BBK Barlow Condensed', 'Barlow Condensed', 'Arial Narrow', sans-serif",
  'big-shoulders-display': "'BBK Big Shoulders Display', 'Big Shoulders Display', Impact, sans-serif",
  poppins: "'BBK Poppins', 'Poppins', 'Segoe UI', sans-serif",
  montserrat: "'BBK Montserrat', 'Montserrat', 'Segoe UI', sans-serif",
  raleway: "'BBK Raleway', 'Raleway', 'Segoe UI', sans-serif",
  'work-sans': "'BBK Work Sans', 'Work Sans', 'Segoe UI', sans-serif",
  'dm-sans': "'BBK DM Sans', 'DM Sans', 'Segoe UI', sans-serif",
  'playfair-display': "'BBK Playfair Display', 'Playfair Display', Georgia, serif",
  'libre-baskerville': "'BBK Libre Baskerville', 'Libre Baskerville', Georgia, serif",
  merriweather: "'BBK Merriweather', 'Merriweather', Georgia, serif",
  lora: "'BBK Lora', 'Lora', Georgia, serif",
  cinzel: "'BBK Cinzel', 'Cinzel', Georgia, serif",
  'abril-fatface': "'BBK Abril Fatface', 'Abril Fatface', Georgia, serif",
};

/** Label paparan untuk dropdown editor — 20 pilihan. */
export const FONT_PILIHAN: ReadonlyArray<{ value: MastheadFontId; label: string; kumpulan: string }> = [
  { value: 'brand', label: 'Inter BBK (asal)', kumpulan: 'Jenama' },
  { value: 'anton', label: 'Anton — tebal tinggi', kumpulan: 'Tebal & tajuk' },
  { value: 'archivo-black', label: 'Archivo Black — hitam padu', kumpulan: 'Tebal & tajuk' },
  { value: 'fjalla-one', label: 'Fjalla One — tajuk akhbar', kumpulan: 'Tebal & tajuk' },
  { value: 'abril-fatface', label: 'Abril Fatface — tebal berhias', kumpulan: 'Tebal & tajuk' },
  { value: 'bebas-neue', label: 'Bebas Neue — tinggi sempit', kumpulan: 'Sempit' },
  { value: 'oswald', label: 'Oswald — sempit moden', kumpulan: 'Sempit' },
  { value: 'teko', label: 'Teko — sangat sempit', kumpulan: 'Sempit' },
  { value: 'saira-condensed', label: 'Saira Condensed — padat', kumpulan: 'Sempit' },
  { value: 'barlow-condensed', label: 'Barlow Condensed — padat bersih', kumpulan: 'Sempit' },
  { value: 'big-shoulders-display', label: 'Big Shoulders — papan tanda', kumpulan: 'Sempit' },
  { value: 'montserrat', label: 'Montserrat — bulat kukuh', kumpulan: 'Moden & bersih' },
  { value: 'poppins', label: 'Poppins — bulat lembut', kumpulan: 'Moden & bersih' },
  { value: 'raleway', label: 'Raleway — elegan nipis', kumpulan: 'Moden & bersih' },
  { value: 'work-sans', label: 'Work Sans — neutral', kumpulan: 'Moden & bersih' },
  { value: 'dm-sans', label: 'DM Sans — mesra', kumpulan: 'Moden & bersih' },
  { value: 'playfair-display', label: 'Playfair Display — klasik akhbar', kumpulan: 'Serif' },
  { value: 'libre-baskerville', label: 'Libre Baskerville — buku', kumpulan: 'Serif' },
  { value: 'merriweather', label: 'Merriweather — serif tebal', kumpulan: 'Serif' },
  { value: 'lora', label: 'Lora — serif moden', kumpulan: 'Serif' },
  { value: 'cinzel', label: 'Cinzel — ukiran Rom', kumpulan: 'Serif' },
];

