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
  active?: boolean;
  sortOrder?: number;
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
  /** Nota sumber/temu bual dalaman; tidak disertakan dalam paparan awam. */
  sources: string;
  /** Atribusi sumber yang telah disemak khusus untuk penerbitan awam. */
  publicSources?: string;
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
  /** Klasifikasi sumber/editorial yang boleh digunakan dalam pemilihan kandungan muka hadapan. */
  contentLabel?: ContentLabel;
  /** Tarikh asal rekod/kejadian bagi artikel 'rekod-terdahulu'. */
  recordDate?: string;
  /**
   * Jenis rekod rasmi KRT — mengawal label yang dipaparkan pada kad dan
   * halaman artikel (lihat `recordKindMeta` di bawah):
   *  - 'aktiviti'  : REKOD AKTIVITI KRT
   *  - 'mesyuarat' : REKOD MESYUARAT KRT
   *  - 'arkib'     : ARKIB KOMUNITI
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
  /** Rujukan dokumen dalaman; sengaja tidak diwajibkan atau didedahkan pada paparan awam. */
  dokumen?: string;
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
  action: 'submitted' | 'edited' | 'revision_requested' | 'approved' | 'rejected' | 'published' | 'scheduled' | 'archived' | 'retracted' | 'corrected' | 'deleted';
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
  /** Storage object path when the asset was uploaded to newsroom-media. */
  storagePath?: string;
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
  /** Metadata pilihan lampiran sahaja; fail tidak dihantar atau disimpan oleh laman ini. */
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
}

export interface NewsroomState {
  categories: NewsCategory[];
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
  /** Additional gallery image URLs, in public display order. */
  additionalImages?: string[];
  imageCredit: string;
  coverageDate: string;
  sources: string;
  videoUrl?: string;
  assignmentId?: string;
  status?: ArticleStatus;
}
