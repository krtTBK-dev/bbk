/**
 * MODEL PENGGUNA & AUDIT (Pusingan 52)
 * ====================================
 * Bentuk data ini direka supaya boleh dipindahkan terus kepada Supabase:
 *
 *   `profiles`      → id (uuid, = auth.users.id), nama, email, username,
 *                     telefon, jawatan, avatar, role, status, created_at
 *   `audit_log`     → id, actor_id, actor_name, action, target_id,
 *                     target_name, detail, created_at
 *
 * PENTING — TIADA MEDAN KATA LALUAN DI MANA-MANA DALAM MODUL INI.
 * Kata laluan hanya akan dikendalikan oleh Supabase Auth (`auth.users`),
 * bukan oleh storan frontend. Lihat `AUTH_LIMITS` dalam
 * `lib/auth/access.ts` untuk senarai jelas apa yang BELUM berfungsi.
 */

export type UserRole = 'ketua-editor' | 'wartawan';

export type UserStatus = 'aktif' | 'tidak-aktif' | 'digantung';

export const ROLE_LABEL: Record<UserRole, string> = {
  'ketua-editor': 'Ketua Editor',
  wartawan: 'Wartawan',
};

export const STATUS_LABEL: Record<UserStatus, string> = {
  aktif: 'Aktif',
  'tidak-aktif': 'Tidak Aktif',
  digantung: 'Digantung',
};

/** Profil pengguna. Tiada kata laluan — sengaja. */
export interface UserProfile {
  /** Sama dengan `auth.users.id` apabila Supabase disambungkan. */
  id: string;
  fullName: string;
  /** E-mel log masuk (unik). */
  email: string;
  /** ID pengguna untuk paparan/admin (unik). */
  username: string;
  phone?: string;
  /** Jawatan editorial, contoh: "Wartawan Biro Sukan". */
  title?: string;
  /** Data URL gambar profil (dimampatkan). Pilihan. */
  avatarUrl?: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
  /** Jejak akaun wartawan sedia ada dalam newsroom (jika ada). */
  newsroomReporterId?: string;
  /**
   * Akaun yang dicipta tetapi belum menetapkan kata laluan. Apabila
   * Supabase disambungkan, ini menjadi `invited_at` + `invite_token`.
   */
  invitedAt?: string;
  /** Catatan dalaman editor — tidak dipaparkan kepada wartawan. */
  internalNote?: string;
}

export type AuditAction =
  | 'tambah-pengguna'
  | 'sunting-pengguna'
  | 'nyahaktif-pengguna'
  | 'aktifkan-pengguna'
  | 'gantung-pengguna'
  | 'buang-pengguna'
  | 'log-masuk-pratonton'
  | 'log-keluar-pratonton'
  | 'jemput-semula';

export const AUDIT_LABEL: Record<AuditAction, string> = {
  'tambah-pengguna': 'Tambah akaun wartawan',
  'sunting-pengguna': 'Sunting maklumat akaun',
  'nyahaktif-pengguna': 'Nyahaktif akaun',
  'aktifkan-pengguna': 'Aktifkan semula akaun',
  'gantung-pengguna': 'Gantung akaun',
  'buang-pengguna': 'Buang akaun',
  'log-masuk-pratonton': 'Log masuk (pratonton)',
  'log-keluar-pratonton': 'Log keluar (pratonton)',
  'jemput-semula': 'Hantar semula jemputan',
};

export interface AuditEntry {
  id: string;
  action: AuditAction;
  actorId: string;
  actorName: string;
  targetId: string;
  targetName: string;
  /** Butiran tindakan, contoh: "Status: aktif → tidak-aktif". */
  detail: string;
  createdAt: string;
}

export interface UserStore {
  version: 2;
  /** Akaun Ketua Editor yang SEDIA ADA dalam demo (bukan dicipta melalui borang). */
  chief: UserProfile;
  reporters: UserProfile[];
  audit: AuditEntry[];
  savedAt: string;
}

export const USERS_KEY = 'bbk-users-v1';
export const USERS_EVENT = 'bbk-users-change';

/**
 * Sesi login pratonton. HANYA menyimpan id, peranan dan waktu —
 * bukan kata laluan, bukan token, bukan kelayakan.
 */
export const SESSION_KEY = 'bbk-auth-preview';
export const SESSION_EVENT = 'bbk-auth-preview-change';

export interface PreviewSession {
  userId: string;
  role: UserRole;
  name: string;
  signedInAt: string;
  /** Elemen UI prototaip sahaja — tidak melanjutkan sesi sebenar. */
  remember: boolean;
}
