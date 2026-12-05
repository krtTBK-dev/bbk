'use client';

/**
 * HOMEPAGE VISUAL MANAGER — lapisan data
 * ======================================
 * Modul ini membolehkan editor menyusun, menyembunyikan dan membuang seksyen
 * muka hadapan TANPA mengubah kod. Ia hanya mengurus halaman `/`.
 *
 * SENI BINA STORAN
 * ----------------
 * Projek ini masih menggunakan localStorage (tiada backend). Modul ini
 * menyimpan DUA salinan susun atur:
 *
 *   draft      — kerja editor yang belum diterbitkan
 *   published  — susun atur yang benar-benar dibaca oleh muka hadapan awam
 *
 * Muka hadapan HANYA membaca `published`. Ini bermakna editor boleh mengubah
 * apa sahaja dalam modul dan pengunjung tidak melihat sebarang perubahan
 * sehingga butang "Terbitkan Perubahan" ditekan.
 *
 * Kunci storan berasingan daripada `bbk-newsroom-v19` supaya susun atur tidak
 * boleh merosakkan artikel, dan `resetDemo()` newsroom tidak memadamnya
 * secara tidak sengaja.
 */

export const HOMEPAGE_LAYOUT_KEY = 'bbk-homepage-layout-v1';
export const HOMEPAGE_LAYOUT_EVENT = 'bbk-homepage-layout-change';

export type HomepageSectionId =
  /* Zon muka hadapan (grid 2 kolum — kedudukan tetap) */
  | 'utama'
  | 'lagi-berita'
  | 'tumpuan-editor'
  | 'ringkasan'
  /* Aliran utama selepas grid */
  | 'pilihan-editor'
  | 'laporan-khas'
  | 'berita-terkini'
  | 'biro-group'
  | 'galeri'
  | 'seruan-komuniti'
  /* Biro di dalam "Liputan Mengikut Bidang" */
  | 'biro-berita-komuniti'
  | 'biro-pendidikan'
  | 'biro-ekonomi'
  | 'biro-kesihatan'
  | 'biro-sukan'
  | 'biro-kebudayaan'
  | 'biro-agama'
  | 'biro-pembangunan'
  /* Bar sisi dalam seksyen Berita Terkini */
  | 'paling-dibaca'
  | 'suara-penduduk'
  | 'dunia-perniagaan';

export type HomepageZone = 'grid' | 'utama' | 'biro' | 'sisi';

export interface HomepageSectionConfig {
  id: HomepageSectionId;
  /** Dipaparkan kepada pengunjung atau tidak. */
  visible: boolean;
  /**
   * Dibuang daripada muka hadapan. Berbeza daripada `visible` hanya dari segi
   * maksud kepada editor: "dibuang" bermaksud seksyen itu ditanggalkan
   * sepenuhnya dan dipindahkan ke senarai komponen tersedia. Artikel, gambar
   * dan rekod asal TIDAK disentuh sama sekali.
   */
  removed: boolean;
  title?: string;
  subtitle?: string;
  limit?: number;
  /** Senarai slug artikel pilihan editor (hanya untuk `pilihan-editor`). */
  picks?: string[];
  showImage?: boolean;
  showSummary?: boolean;
}

export interface HomepageLayoutSnapshot {
  sections: HomepageSectionConfig[];
  publishedAt: string | null;
  savedAt: string | null;
}

export interface HomepageLayoutStore {
  draft: HomepageLayoutSnapshot;
  published: HomepageLayoutSnapshot;
}

/** Metadata paparan untuk setiap seksyen (tidak disimpan — kod sahaja). */
export interface HomepageSectionMeta {
  id: HomepageSectionId;
  label: string;
  zone: HomepageZone;
  /** Penerangan ringkas untuk editor. */
  hint: string;
  /** Boleh susun semula mengikut drag? */
  draggable: boolean;
  /** Tajuk boleh disunting? */
  canTitle: boolean;
  canSubtitle: boolean;
  /** Julat bilangan artikel. `null` = tiada kawalan bilangan. */
  limitRange: [number, number] | null;
  canPickArticles?: boolean;
  canToggleMedia?: boolean;
  /** Jika true, seksyen tidak dibaca oleh muka hadapan (kumpulan/placeholder). */
  container?: boolean;
}

export const HOMEPAGE_SECTION_META: HomepageSectionMeta[] = [
  /* ---- Zon muka hadapan: kedudukan tetap dalam grid 2 kolum ---- */
  {
    id: 'utama',
    label: 'Berita Utama',
    zone: 'grid',
    hint: 'Laporan utama (lead). Artikel tidak dipadam jika seksyen disembunyikan.',
    draggable: false,
    canTitle: false,
    canSubtitle: false,
    limitRange: null,
  },
  {
    id: 'lagi-berita',
    label: 'Lagi Berita Hari Ini',
    zone: 'grid',
    hint: 'Senarai tajuk di bawah laporan utama.',
    draggable: false,
    canTitle: true,
    canSubtitle: false,
    limitRange: [1, 6],
  },
  {
    id: 'tumpuan-editor',
    label: 'Tumpuan Editor',
    zone: 'grid',
    hint: 'Kolum kanan: artikel yang ditanda sebagai pilihan editor.',
    draggable: false,
    canTitle: true,
    canSubtitle: false,
    limitRange: [1, 5],
  },
  {
    id: 'ringkasan',
    label: 'Ringkasan',
    zone: 'grid',
    hint: 'Tajuk ringkas di bawah Tumpuan Editor.',
    draggable: false,
    canTitle: true,
    canSubtitle: false,
    limitRange: [1, 6],
  },

  /* ---- Aliran utama ---- */
  {
    id: 'pilihan-editor',
    label: 'Berita Pilihan Editor',
    zone: 'utama',
    hint: 'Grid pilihan editor. Anda boleh memilih artikel tertentu (maksimum 8).',
    draggable: true,
    canTitle: true,
    canSubtitle: true,
    limitRange: [1, 8],
    canPickArticles: true,
    canToggleMedia: true,
  },
  {
    id: 'laporan-khas',
    label: 'Laporan Khas',
    zone: 'utama',
    hint: 'Liputan mendalam bergambar besar. Hanya satu artikel dipaparkan.',
    draggable: true,
    canTitle: true,
    canSubtitle: false,
    limitRange: null,
    canToggleMedia: true,
  },
  {
    id: 'berita-terkini',
    label: 'Berita Terkini',
    zone: 'utama',
    hint: 'Senarai berita terkini bersama bar sisi.',
    draggable: true,
    canTitle: true,
    canSubtitle: true,
    limitRange: [1, 12],
  },
  {
    id: 'biro-group',
    label: 'Liputan Mengikut Bidang',
    zone: 'utama',
    hint: 'Bekas 8 biro. Seret bekas ini untuk mengubah kedudukannya dalam halaman; susunan biro di dalamnya diurus dalam kumpulan "Biro".',
    draggable: true,
    canTitle: true,
    canSubtitle: true,
    limitRange: null,
    container: true,
  },
  {
    id: 'galeri',
    label: 'Galeri Kehidupan Komuniti',
    zone: 'utama',
    hint: 'Grid cerita foto.',
    draggable: true,
    canTitle: true,
    canSubtitle: true,
    limitRange: [1, 5],
  },
  {
    id: 'seruan-komuniti',
    label: 'Seruan Komuniti',
    zone: 'utama',
    hint: 'Panel "Cadangkan liputan" di bahagian bawah muka hadapan.',
    draggable: true,
    canTitle: true,
    canSubtitle: true,
    limitRange: null,
  },

  /* ---- Biro ---- */
  { id: 'biro-berita-komuniti', label: 'Berita Komuniti', zone: 'biro', hint: 'Blok biro Berita Komuniti.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [0, 4] },
  { id: 'biro-pendidikan', label: 'Pendidikan', zone: 'biro', hint: 'Blok biro Pendidikan.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [0, 4] },
  { id: 'biro-ekonomi', label: 'Ekonomi & Keusahawanan', zone: 'biro', hint: 'Blok biro Ekonomi.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [0, 4] },
  { id: 'biro-kesihatan', label: 'Kesihatan & Alam Sekitar', zone: 'biro', hint: 'Blok biro Kesihatan.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [0, 4] },
  { id: 'biro-sukan', label: 'Sukan & Rekreasi', zone: 'biro', hint: 'Blok biro Sukan.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [0, 4] },
  { id: 'biro-kebudayaan', label: 'Kebudayaan & Sosial', zone: 'biro', hint: 'Blok biro Kebudayaan.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [0, 4] },
  { id: 'biro-agama', label: 'Agama', zone: 'biro', hint: 'Blok biro Agama.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [0, 4] },
  { id: 'biro-pembangunan', label: 'Pembangunan', zone: 'biro', hint: 'Blok biro Pembangunan.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [0, 4] },

  /* ---- Bar sisi ---- */
  { id: 'paling-dibaca', label: 'Paling Banyak Dibaca', zone: 'sisi', hint: 'Senarai ikut kiraan paparan sebenar pada peranti ini.', draggable: true, canTitle: true, canSubtitle: false, limitRange: [1, 5] },
  { id: 'suara-penduduk', label: 'Suara Penduduk', zone: 'sisi', hint: 'Panel aduan/cadangan penduduk.', draggable: true, canTitle: true, canSubtitle: true, limitRange: null },
  { id: 'dunia-perniagaan', label: 'Dunia Perniagaan & Digital', zone: 'sisi', hint: 'Panel direktori e-dagang.', draggable: true, canTitle: true, canSubtitle: true, limitRange: null },
];

export const META_BY_ID: Record<HomepageSectionId, HomepageSectionMeta> = HOMEPAGE_SECTION_META.reduce(
  (map, meta) => ({ ...map, [meta.id]: meta }),
  {} as Record<HomepageSectionId, HomepageSectionMeta>,
);

/** Susunan asal kilang. "Pulihkan Susun Atur Asal" kembali ke sini. */
export const DEFAULT_ORDER: HomepageSectionId[] = HOMEPAGE_SECTION_META.map((meta) => meta.id);

/** Tetapan lalai setiap seksyen. */
function defaultsFor(id: HomepageSectionId): HomepageSectionConfig {
  const base: HomepageSectionConfig = { id, visible: true, removed: false };
  switch (id) {
    case 'lagi-berita': return { ...base, title: 'Lagi Berita Hari Ini', limit: 3 };
    case 'tumpuan-editor': return { ...base, title: 'Tumpuan Editor', limit: 3 };
    case 'ringkasan': return { ...base, title: 'Ringkasan', limit: 3 };
    case 'pilihan-editor': return { ...base, title: 'Berita Pilihan Editor', subtitle: 'Dipilih untuk anda', limit: 3, picks: [], showImage: true, showSummary: true };
    case 'laporan-khas': return { ...base, title: 'Laporan Khas', showImage: true, showSummary: true };
    case 'berita-terkini': return { ...base, title: 'Berita Terkini', subtitle: 'Dikemas kini', limit: 6 };
    case 'biro-group': return { ...base, title: 'Liputan Mengikut Bidang', subtitle: 'Lapan biro · satu komuniti' };
    case 'galeri': return { ...base, title: 'Galeri Kehidupan Komuniti', subtitle: 'Melalui lensa', limit: 5 };
    case 'seruan-komuniti': return { ...base, title: 'Ada cerita di sebalik setiap pintu.', subtitle: 'Berita bermula daripada anda' };
    case 'paling-dibaca': return { ...base, title: 'Paling Banyak Dibaca', limit: 5 };
    case 'suara-penduduk': return { ...base, title: 'Apa yang perlu kami ketahui?', subtitle: 'Suara penduduk' };
    case 'dunia-perniagaan': return { ...base, title: 'Dunia Perniagaan & Digital', subtitle: 'Ekonomi komuniti · e-dagang' };
    default:
      if (id.startsWith('biro-')) return { ...base, limit: 2 };
      return base;
  }
}

export function createDefaultSections(): HomepageSectionConfig[] {
  return DEFAULT_ORDER.map(defaultsFor);
}

function blankSnapshot(): HomepageLayoutSnapshot {
  return { sections: createDefaultSections(), publishedAt: null, savedAt: null };
}

/**
 * Gabungkan senarai tersimpan dengan metadata semasa:
 *  - id tidak dikenali dibuang (modul lama tidak boleh merosakkan halaman)
 *  - seksyen baharu ditambah di hujung supaya ia tetap muncul
 *  - nilai tidak sah dikembalikan ke lalai
 */
export function normalizeSections(raw: unknown): HomepageSectionConfig[] {
  const list = Array.isArray(raw) ? (raw as Partial<HomepageSectionConfig>[]) : [];
  const seen = new Set<HomepageSectionId>();
  const out: HomepageSectionConfig[] = [];

  for (const item of list) {
    const id = item?.id as HomepageSectionId | undefined;
    if (!id || !META_BY_ID[id] || seen.has(id)) continue;
    seen.add(id);
    const def = defaultsFor(id);
    const meta = META_BY_ID[id];
    const limit = typeof item.limit === 'number' && meta.limitRange
      ? Math.min(meta.limitRange[1], Math.max(meta.limitRange[0], Math.round(item.limit)))
      : def.limit;
    out.push({
      id,
      visible: item.visible !== false,
      removed: item.removed === true,
      title: typeof item.title === 'string' ? item.title.slice(0, 120) : def.title,
      subtitle: typeof item.subtitle === 'string' ? item.subtitle.slice(0, 120) : def.subtitle,
      limit,
      picks: Array.isArray(item.picks) ? item.picks.filter((slug): slug is string => typeof slug === 'string').slice(0, 8) : def.picks,
      showImage: item.showImage !== false,
      showSummary: item.showSummary !== false,
    });
  }

  /* Seksyen yang belum ada dalam storan (modul dikemas kini) ditambah di hujung. */
  for (const id of DEFAULT_ORDER) {
    if (!seen.has(id)) out.push(defaultsFor(id));
  }
  return out;
}

function normalizeSnapshot(raw: unknown): HomepageLayoutSnapshot {
  const data = (raw ?? {}) as Partial<HomepageLayoutSnapshot>;
  return {
    sections: normalizeSections(data.sections),
    publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : null,
    savedAt: typeof data.savedAt === 'string' ? data.savedAt : null,
  };
}

export function readLayoutStore(): HomepageLayoutStore {
  if (typeof window === 'undefined') return { draft: blankSnapshot(), published: blankSnapshot() };
  try {
    const raw = window.localStorage.getItem(HOMEPAGE_LAYOUT_KEY);
    if (!raw) return { draft: blankSnapshot(), published: blankSnapshot() };
    const parsed = JSON.parse(raw) as Partial<HomepageLayoutStore>;
    return {
      draft: normalizeSnapshot(parsed.draft),
      published: normalizeSnapshot(parsed.published),
    };
  } catch {
    /* Storan rosak: kembali ke susunan asal, jangan biarkan halaman kosong. */
    return { draft: blankSnapshot(), published: blankSnapshot() };
  }
}

export function writeLayoutStore(store: HomepageLayoutStore) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(HOMEPAGE_LAYOUT_KEY, JSON.stringify(store));
  window.dispatchEvent(new CustomEvent(HOMEPAGE_LAYOUT_EVENT));
}

export function defaultStore(): HomepageLayoutStore {
  return { draft: blankSnapshot(), published: blankSnapshot() };
}

/* ------------------------------------------------------------------ */
/* Pembantu baca                                                       */
/* ------------------------------------------------------------------ */

export function sectionOf(sections: HomepageSectionConfig[], id: HomepageSectionId): HomepageSectionConfig | undefined {
  return sections.find((section) => section.id === id);
}

/** Seksyen yang benar-benar dipaparkan kepada pengunjung. */
export function isShowing(sections: HomepageSectionConfig[], id: HomepageSectionId): boolean {
  const section = sectionOf(sections, id);
  return Boolean(section && !section.removed && section.visible);
}

export function orderedIds(sections: HomepageSectionConfig[], zone: HomepageZone): HomepageSectionId[] {
  return sections.filter((section) => META_BY_ID[section.id]?.zone === zone).map((section) => section.id);
}
