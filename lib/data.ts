import type { Bureau, NewsCategory, NewsroomState } from './types';

/** Kategori portal statik untuk navigasi awam. */
export const categories: NewsCategory[] = [
  { id: 'community', name: 'Berita Komuniti', slug: 'berita-komuniti', description: 'Berita, rekod dan isu setempat Taman Bukit Kepayang.' },
  { id: 'economy', name: 'Ekonomi', slug: 'ekonomi', bureauId: 'economy', description: 'Usahawan, peluang perniagaan dan ekonomi tempatan.' },
  { id: 'health', name: 'Kesihatan & Alam Sekitar', slug: 'kesihatan-alam-sekitar', bureauId: 'health', description: 'Kesihatan masyarakat dan alam sekitar.' },
  { id: 'culture', name: 'Kebudayaan & Sosial', slug: 'kebudayaan-sosial', bureauId: 'culture', description: 'Perayaan, seni, warisan dan hubungan masyarakat.' },
  { id: 'education', name: 'Pendidikan', slug: 'pendidikan', bureauId: 'education', description: 'Pendidikan, program ilmu dan pembangunan belia.' },
  { id: 'welfare', name: 'Kebajikan', slug: 'kebajikan', bureauId: 'welfare', description: 'Bantuan dan program kesejahteraan masyarakat.' },
  { id: 'security', name: 'Keselamatan', slug: 'keselamatan', bureauId: 'security', description: 'Keselamatan kejiranan dan maklumat awam.' },
  { id: 'sports', name: 'Sukan & Rekreasi', slug: 'sukan-rekreasi', bureauId: 'sports', description: 'Sukan dan rekreasi penduduk.' },
  { id: 'religion', name: 'Agama', slug: 'agama', bureauId: 'religion', description: 'Aktiviti surau, masjid dan program keagamaan.' },
  { id: 'development', name: 'Pembangunan', slug: 'pembangunan', description: 'Projek, infrastruktur dan kemudahan awam.' },
  { id: 'voices', name: 'Suara Penduduk', slug: 'suara-penduduk', description: 'Pandangan dan isu kepentingan bersama.' },
];

/** Artikel awam dimuatkan daripada snapshot baca sahaja dalam `lib/public-fallback.ts`. */
export const seedArticles: import('./types').Article[] = [];

/** Tiada akaun atau rekod editorial dalam release portal awam ini. */
export const initialBureaus: Bureau[] = [];

export const initialNewsroomState: NewsroomState = {
  categories,
  articles: [],
  assignments: [],
  reviews: [],
  announcements: [],
  media: [],
  analytics: [],
  messages: [],
  reporters: [],
  bureaus: initialBureaus,
  settings: {
    editorName: '',
    organizationVerified: false,
    facebookUrl: 'https://www.facebook.com/krttbk',
    instagramUrl: '',
    whatsappUrl: '',
    contactEmail: 'krtbukitkepayang@gmail.com',
  },
};

export const workflowSteps = [
  'Tugasan baharu', 'Dalam liputan', 'Laporan dihantar', 'Menunggu semakan editor', 'Pembetulan jika perlu', 'Diluluskan', 'Dijadualkan / Diterbitkan', 'Diarkibkan',
];
