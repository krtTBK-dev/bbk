import { surahanArticles } from './surahan-bukit-kepayang';
import type { Article, Assignment, Bureau, NewsCategory, NewsroomState, Reporter } from './types';
import { laporanKrtArticles, laporanKrtBatch2, laporanKrtBatch3 } from './laporan-krt';

export const categories: NewsCategory[] = [
  { id: 'community', name: 'Berita Komuniti', slug: 'berita-komuniti', description: 'Nadi kehidupan, aktiviti dan cerita penduduk Bukit Kepayang.' },
  { id: 'economy', name: 'Ekonomi', slug: 'ekonomi', bureauId: 'economy', description: 'Usahawan, peluang perniagaan dan ekonomi tempatan.' },
  { id: 'health', name: 'Kesihatan & Alam Sekitar', slug: 'kesihatan-alam-sekitar', bureauId: 'health', description: 'Kesejahteraan, kebersihan dan alam sekitar kejiranan.' },
  { id: 'culture', name: 'Kebudayaan & Sosial', slug: 'kebudayaan-sosial', bureauId: 'culture', description: 'Perayaan, seni, warisan dan hubungan masyarakat.' },
  { id: 'education', name: 'Pendidikan', slug: 'pendidikan', bureauId: 'education', description: 'Kejayaan pelajar, program ilmu dan pembangunan belia.' },
  { id: 'welfare', name: 'Kebajikan', slug: 'kebajikan', bureauId: 'welfare', description: 'Bantuan, ziarah dan program kesejahteraan masyarakat.' },
  { id: 'security', name: 'Keselamatan', slug: 'keselamatan', bureauId: 'security', description: 'Keselamatan kejiranan, pencegahan jenayah dan maklumat awam.' },
  { id: 'sports', name: 'Sukan & Rekreasi', slug: 'sukan-rekreasi', bureauId: 'sports', description: 'Sukan, rekreasi dan gaya hidup aktif penduduk.' },
  { id: 'religion', name: 'Agama', slug: 'agama', bureauId: 'religion', description: 'Aktiviti surau, masjid dan program keagamaan.' },
  { id: 'development', name: 'Pembangunan', slug: 'pembangunan', description: 'Kemajuan projek, infrastruktur dan kemudahan awam.' },
  { id: 'voices', name: 'Suara Penduduk', slug: 'suara-penduduk', description: 'Pandangan, cadangan dan isu kepentingan bersama.' },
];

export const initialBureaus: Bureau[] = [
  { id: 'economy', name: 'Ekonomi / Keusahawanan', shortName: 'Ekonomi', members: ['Azlan Rom', 'Hanif'], coverage: ['Usahawan tempatan', 'Aktiviti ekonomi', 'Dunia Perniagaan & Digital', 'Program keusahawanan', 'Peluang perniagaan'], verified: false },
  { id: 'health', name: 'Kesihatan / Alam Sekitar', shortName: 'Kesihatan', members: ['Syukor (Wak)', 'Apai'], coverage: ['Gotong-royong', 'Kebersihan taman', 'Kesihatan masyarakat', 'Alam sekitar', 'Kempen kesedaran'], verified: false },
  { id: 'culture', name: 'Kebudayaan / Kesenian / Sosial', shortName: 'Kebudayaan', members: ['Pn. Haslinda', 'Pn. Sooriya'], coverage: ['Sambutan perayaan', 'Seni dan kebudayaan', 'Program sosial', 'Warisan masyarakat', 'Aktiviti komuniti'], verified: false },
  { id: 'education', name: 'Pendidikan', shortName: 'Pendidikan', members: ['Naveen', 'eBob'], coverage: ['Kejayaan pelajar', 'Program pendidikan', 'Aktiviti ilmu', 'Motivasi dan pembangunan belia'], verified: false },
  { id: 'welfare', name: 'Kebajikan / Wanita / Masyarakat', shortName: 'Kebajikan', members: ['Che Ros', 'Pn. Salmi'], coverage: ['Aktiviti kebajikan', 'Ziarah masyarakat', 'Program wanita', 'Bantuan komuniti', 'Aktiviti kemasyarakatan'], verified: false },
  { id: 'security', name: 'Keselamatan / SRS', shortName: 'Keselamatan', members: ['Mazuan', 'Cik Yut'], coverage: ['Rondaan keselamatan', 'Pencegahan jenayah', 'Keselamatan kejiranan', 'Maklumat keselamatan awam'], verified: false },
  { id: 'sports', name: 'Rekreasi / Sukan', shortName: 'Sukan', members: ['Sopi', 'Jali'], coverage: ['Bowling', 'Futsal', 'Hiking', 'Pertandingan sukan', 'Aktiviti rekreasi'], verified: false },
  { id: 'religion', name: 'Agama', shortName: 'Agama', members: ['Fauzi', 'Mus'], coverage: ['Aktiviti surau dan masjid', 'Kuliah dan ceramah', 'Program keagamaan', 'Kebajikan berasaskan komuniti'], verified: false },
];

export const initialReporters: Reporter[] = [
  { id: 'reporter-1', name: 'Wartawan 1', email: '', role: 'reporter', active: true },
  { id: 'reporter-2', name: 'Wartawan 2', email: '', role: 'reporter', active: true },
  { id: 'reporter-3', name: 'Wartawan 3', email: '', role: 'reporter', active: true },
];

const common = {
  additionalImages: [] as string[],
  editorPick: false,
  lead: false,
  specialReport: false,
  photoStory: false,
  sponsored: false,
  demo: true,
};

const published = (article: Omit<Article, keyof typeof common | 'createdAt' | 'updatedAt' | 'status'> & Partial<Pick<Article, 'lead' | 'editorPick' | 'specialReport' | 'photoStory' | 'additionalImages' | 'quote'>>): Article => ({
  ...common,
  ...article,
  status: 'published',
  createdAt: article.publishedAt ?? '2026-12-01T08:00:00+08:00',
  updatedAt: article.publishedAt ?? '2026-12-01T08:00:00+08:00',
});

export const seedArticles: Article[] = [
  /* ==================================================================== */
  /* ARTIKEL BUKIT KEPAYANG — 6 rencana berasaskan sumber awam            */
  /* Semua berkaitan Bukit Kepayang / Taman Bukit Kepayang sahaja.        */
  /* Dibuang: 17 artikel demo generik, 6 rekod KRT (arkib) atas arahan.  */
  /* ==================================================================== */
  /**
   * Penetapan slot editorial muka hadapan (bukan perubahan fakta):
   *  - Laporan Khas : rencana laluan pendakian (a2)
   *  - Pilihan Editor: mengenali taman (a5) + khazanah hijau (a1) + laluan (a2)
   *  - Cerita Foto  : Kanni Kovil (a6)
   * Tanpa ini, bahagian Laporan Khas dan Pilihan Editor kosong kerana
   * artikel demo generik yang mengisinya dahulu telah dibuang.
   */
  ...surahanArticles.map((entry) => ({
    ...common,
    ...entry,
    /* Slot Laporan Utama kini dipegang laporan rasmi KRT (arahan editor
       4 Disember 2026), jadi rencana kajian tidak lagi menandakan `lead`. */
    lead: false,
    specialReport: entry.id === 'kajian-a2' ? true : Boolean(entry.specialReport),
    editorPick: ['kajian-a1', 'kajian-a2', 'kajian-a5'].includes(entry.id) ? true : Boolean(entry.editorPick),
    photoStory: entry.id === 'kajian-a6' ? true : Boolean(entry.photoStory),
    additionalImages: entry.additionalImages,
    status: 'published' as const,
    createdAt: entry.publishedAt,
    updatedAt: entry.publishedAt,
    demo: true,
    contentLabel: entry.contentLabel,
    recordDate: entry.recordDate,
    replacementNote: entry.replacementNote,
  })),

  /**
   * LAPORAN RASMI KRT — empat dokumen yang dibekalkan editor.
   * Berbeza daripada empat rencana kajian di atas: ini rekod laporan sebenar
   * KRT, dengan label `rekod-terdahulu` dan jenis rekod (aktiviti/mesyuarat).
   * Teks, nama, tarikh dan angka diambil terus daripada dokumen.
   */
  ...[...laporanKrtArticles, ...laporanKrtBatch2, ...laporanKrtBatch3].map((entry) => ({
    ...common,
    ...entry,
    additionalImages: entry.additionalImages,
    status: 'published' as const,
    createdAt: entry.publishedAt,
    updatedAt: entry.publishedAt,
    demo: false,
    contentLabel: entry.contentLabel,
    recordDate: entry.recordDate,
    recordKind: entry.recordKind,
    recordMeta: entry.recordMeta,
    imageCaptions: entry.imageCaptions,
    editorFlags: entry.editorFlags,
    replacementNote: entry.replacementNote,
  })),
];

export const seedAssignments: Assignment[] = [
  { id: 'as1', title: 'Liputan gotong-royong susulan', reporterId: 'reporter-1', category: 'kesihatan-alam-sekitar', bureauId: 'health', location: 'Lokasi akan disahkan', coverageDate: '2026-12-06T08:00', instructions: 'Dapatkan maklumat penganjur, pengagihan tugas dan tiga petikan peserta. Sahkan kebenaran gambar.', priority: 'high', status: 'in_coverage', createdAt: '2026-12-03T12:00:00+08:00', updatedAt: '2026-12-04T08:00:00+08:00' },
  { id: 'as4', title: 'Dokumentasi sejarah taman', reporterId: 'reporter-1', category: 'berita-komuniti', location: 'Bukit Kepayang', coverageDate: '2026-12-09T10:00', instructions: 'Kenal pasti dua penduduk lama dan kumpulkan gambar arkib dengan rekod pemilik.', priority: 'normal', status: 'new', createdAt: '2026-12-04T09:15:00+08:00', updatedAt: '2026-12-04T09:15:00+08:00' },
];

export const initialNewsroomState: NewsroomState = {
  articles: seedArticles,
  assignments: seedAssignments,
  reviews: [
  ],
  announcements: [
    { id: 'n1', text: 'Portal kini memaparkan empat rencana Bukit Kepayang dan sepuluh laporan rasmi KRT dalam bentuk rekod.', active: true, priority: 'important', createdAt: '2026-12-04T08:00:00+08:00' },
    { id: 'n2', text: 'Rencana latar disusun daripada sumber awam. Laporan KRT dinyatakan sebagai rekod, bukan berita terkini.', active: true, priority: 'urgent', createdAt: '2026-12-04T07:00:00+08:00' },
  ],
  media: [],
  analytics: [],
  messages: [],
  reporters: initialReporters,
  bureaus: initialBureaus,
  settings: {
    editorName: 'Lan', organizationVerified: false, facebookUrl: 'https://www.facebook.com/krttbk', instagramUrl: '', whatsappUrl: '', contactEmail: 'krtbukitkepayang@gmail.com', demoNotice: true,
  },
};

export const workflowSteps = [
  'Tugasan baharu', 'Dalam liputan', 'Laporan dihantar', 'Menunggu semakan editor', 'Pembetulan jika perlu', 'Diluluskan', 'Dijadualkan / Diterbitkan', 'Diarkibkan',
];
