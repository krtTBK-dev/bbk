export type Role = 'editor' | 'reporter';

export type ArticleStatus =
  | 'draft'
  | 'in_coverage'
  | 'submitted'
  | 'pending_review'
  | 'revision'
  | 'approved'
  | 'scheduled'
  | 'published'
  | 'archived'
  | 'retracted';

export type AssignmentStatus =
  | 'new'
  | 'in_coverage'
  | 'submitted'
  | 'pending_review'
  | 'revision'
  | 'approved'
  | 'completed'
  | 'cancelled';

export interface NewsCategory {
  id: string;
  name: string;
  slug: string;
  bureauId?: string;
  description: string;
}

export interface Bureau {
  id: string;
  name: string;
  shortName: string;
  members: string[];
  coverage: string[];
  verified: boolean;
}

export interface Reporter {
  id: string;
  name: string;
  email: string;
  role: 'reporter';
  active: boolean;
  /** ID akaun dalam `lib/auth` (Pengurusan Pengguna). Pilihan — rekod lama tiada. */
  accountId?: string;
  phone?: string;
  position?: string;
  avatarUrl?: string;
  createdAt?: string;
  /** Cermin status akaun untuk rujukan UI; status sebenar dalam `lib/auth`. */
  status?: 'aktif' | 'tidak-aktif' | 'digantung';
}

export interface ArticleQuote {
  text: string;
  speaker: string;
  designation?: string;
}

export interface Article {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category: string;
  bureauId?: string;
  reporterId: string;
  reporterName: string;
  heroImage: string;
  imageCredit: string;
  imageSourceUrl?: string;
  additionalImages: string[];
  coverageDate: string;
  publishedAt?: string;
  scheduledAt?: string;
  createdAt: string;
  updatedAt: string;
  status: ArticleStatus;
  sources: string;
  correctionNote?: string;
  correctedAt?: string;
  reviewNote?: string;
  editorPick: boolean;
  lead: boolean;
  specialReport: boolean;
  photoStory: boolean;
  sponsored: boolean;
  videoUrl?: string;
  quote?: ArticleQuote;
  assignmentId?: string;
  demo: boolean;
  /**
   * Label integriti kandungan untuk artikel berasaskan kajian sumber awam.
   * Berasingan daripada `demo` supaya editor boleh membezakan:
   *  - 'kajian-sumber-awam' : bahan demo yang dibina daripada sumber awam
   *  - 'rencana-latar'      : rencana latar (bukan laporan kejadian)
   *  - 'rekod-terdahulu'    : rekod berita yang telah diterbitkan sebelum ini
   * Jika kosong, portal memaparkan label DEMO biasa sahaja.
   */
  contentLabel?: ContentLabel;
  /** Tarikh asal rekod/kejadian bagi artikel 'rekod-terdahulu'. */
  recordDate?: string;
  /**
   * Jenis rekod rasmi KRT — mengawal label yang dipaparkan pada kad dan
   * halaman artikel (lihat `recordKindMeta` di bawah):
   *  - 'aktiviti'  : REKOD AKTIVITI KRT
   *  - 'mesyuarat' : REKOD MESYUARAT KRT
   *  - 'arkib'     : ARKIB KOMUNITI
   * Artikel `demo` tidak menggunakan medan ini.
   */
  recordKind?: RecordKind;
  /** Butiran ringkas laporan asal (tarikh, tempat, penganjur, kehadiran). */
  recordMeta?: RecordMeta;
  /** Perkara yang perlu disemak editor sebelum penerbitan (percanggahan / tidak lengkap). */
  editorFlags?: string[];
  /**
   * Kapsyen asal dokumen bagi setiap gambar, disusun selari dengan urutan
   * `[heroImage, ...additionalImages]`. Kapsyen ini datang terus daripada
   * laporan/minit asal dan TIDAK boleh digantikan dengan kapsyen rekaan.
   */
  imageCaptions?: string[];
  /** Nota penyuntingan: apa yang perlu diganti apabila laporan sebenar tersedia. */
  replacementNote?: string;
}

export type ContentLabel = 'kajian-sumber-awam' | 'rencana-latar' | 'rekod-terdahulu';

export type RecordKind = 'aktiviti' | 'mesyuarat' | 'arkib';

/** Label paparan bagi setiap jenis rekod rasmi KRT. */
export const recordKindMeta: Record<RecordKind, { label: string; description: string }> = {
  aktiviti: {
    label: 'REKOD AKTIVITI KRT',
    description: 'Laporan aktiviti sebenar KRT yang telah berlalu. Bukan berita terkini.',
  },
  mesyuarat: {
    label: 'REKOD MESYUARAT KRT',
    description: 'Minit dan keputusan mesyuarat pentadbiran KRT.',
  },
  arkib: {
    label: 'ARKIB KOMUNITI',
    description: 'Rekod lama komuniti yang disimpan untuk rujukan.',
  },
};

/** Butiran rasmi daripada dokumen asal KRT. Medan kosong bermaksud dokumen tidak menyatakannya. */
export interface RecordMeta {
  jenis: string;
  tarikh?: string;
  masa?: string;
  tempat?: string;
  penganjur?: string;
  pengerusi?: string;
  pencatat?: string;
  hadir?: string;
  dokumen: string;
}

export interface Assignment {
  id: string;
  title: string;
  reporterId: string;
  category: string;
  bureauId?: string;
  location: string;
  coverageDate: string;
  instructions: string;
  priority: 'normal' | 'high' | 'urgent';
  status: AssignmentStatus;
  articleId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EditorialReview {
  id: string;
  articleId: string;
  editorName: string;
  action: 'submitted' | 'edited' | 'revision_requested' | 'approved' | 'rejected' | 'published' | 'scheduled' | 'archived' | 'retracted' | 'corrected';
  note: string;
  createdAt: string;
}

export interface Announcement {
  id: string;
  text: string;
  articleSlug?: string;
  active: boolean;
  priority: 'important' | 'urgent';
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  name: string;
  type: 'image' | 'video' | 'poster';
  url: string;
  credit: string;
  category: string;
  createdAt: string;
  localOnly: boolean;
}

export interface AnalyticsEvent {
  id: string;
  type: 'view' | 'share' | 'outbound_click';
  articleId?: string;
  readerId: string;
  source: string;
  platform?: string;
  createdAt: string;
}

export interface NewsroomMessage {
  id: string;
  type: 'contact' | 'correction' | 'business' | 'complaint';
  name: string;
  contact: string;
  subject: string;
  message: string;
  articleSlug?: string;
  /**
   * Metadata lampiran (nama, saiz, jenis). Fail TIDAK disimpan dalam
   * localStorage — hanya butirannya dicatat supaya editor tahu lampiran
   * pernah dipilih. Storan pelayar tidak sesuai untuk fail binari.
   */
  attachments?: { name: string; size: number; type: string }[];
  createdAt: string;
  read: boolean;
}

export interface PublicationSettings {
  editorName: string;
  organizationVerified: boolean;
  facebookUrl: string;
  instagramUrl: string;
  whatsappUrl: string;
  contactEmail: string;
  demoNotice: boolean;
}

export interface NewsroomState {
  articles: Article[];
  assignments: Assignment[];
  reviews: EditorialReview[];
  announcements: Announcement[];
  media: MediaAsset[];
  analytics: AnalyticsEvent[];
  messages: NewsroomMessage[];
  reporters: Reporter[];
  bureaus: Bureau[];
  settings: PublicationSettings;
}

export interface ArticleInput {
  title: string;
  summary: string;
  body: string;
  category: string;
  bureauId?: string;
  heroImage: string;
  imageCredit: string;
  coverageDate: string;
  sources: string;
  videoUrl?: string;
  assignmentId?: string;
  status?: ArticleStatus;
}
