'use client';

/**
 * STORAN PENGGUNA & AUDIT (Pusingan 52)
 * =====================================
 * Prototaip: localStorage. Hanya pelayar/peranti ini.
 * TIADA kata laluan disimpan di sini — lihat `lib/auth/types.ts`.
 */

import {
  SESSION_EVENT,
  SESSION_KEY,
  USERS_EVENT,
  USERS_KEY,
  type AuditAction,
  type AuditEntry,
  type PreviewSession,
  type UserProfile,
  type UserStore,
  type UserStatus,
} from './types';

const now = () => new Date().toISOString();
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Akaun Ketua Editor sedia ada dalam demo. Bukan dicipta melalui borang. */
export const CHIEF_ID = 'user-ketua-editor';

export function defaultUserStore(): UserStore {
  const t = now();
  const chief: UserProfile = {
    id: CHIEF_ID,
    fullName: 'Ketua Editor BBK',
    email: 'krtbukitkepayang@gmail.com',
    username: 'ketuaeditor',
    title: 'Ketua Editor',
    role: 'ketua-editor',
    status: 'aktif',
    createdAt: t,
    updatedAt: t,
  };
  return { version: 2, chief, reporters: [], audit: [], savedAt: t };
}

function sahkan(p: unknown): p is UserProfile {
  if (!p || typeof p !== 'object') return false;
  const u = p as Partial<UserProfile>;
  return typeof u.id === 'string' && typeof u.fullName === 'string' && typeof u.email === 'string';
}

export function readUserStore(): UserStore {
  if (typeof window === 'undefined') return defaultUserStore();
  try {
    const raw = window.localStorage.getItem(USERS_KEY);
    if (!raw) return defaultUserStore();
    const parsed = JSON.parse(raw) as Partial<UserStore>;
    const d = defaultUserStore();
    return {
      version: 2,
      chief: sahkan(parsed.chief) ? { ...parsed.chief, role: 'ketua-editor' } : d.chief,
      /* Peranan wartawan DIPAKSA — tiada akaun wartawan boleh menjadi editor. */
      reporters: Array.isArray(parsed.reporters)
        ? parsed.reporters.filter(sahkan).map((r) => ({ ...r, role: 'wartawan' as const }))
        : [],
      audit: Array.isArray(parsed.audit) ? (parsed.audit as AuditEntry[]).filter((a) => a && typeof a.id === 'string') : [],
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : d.savedAt,
    };
  } catch {
    return defaultUserStore();
  }
}

export function writeUserStore(store: UserStore): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(USERS_KEY, JSON.stringify({ ...store, savedAt: now() }));
  window.dispatchEvent(new Event(USERS_EVENT));
}

/** Semua akaun (Ketua Editor + wartawan). */
export function allUsers(store: UserStore): UserProfile[] {
  return [store.chief, ...store.reporters];
}

/** Cari akaun mengikut e-mel ATAU ID pengguna. */
export function findUser(store: UserStore, identifier: string): UserProfile | undefined {
  const q = identifier.trim().toLowerCase();
  if (!q) return undefined;
  return allUsers(store).find((u) => u.email.toLowerCase() === q || u.username.toLowerCase() === q);
}

export function tambahAudit(
  store: UserStore,
  action: AuditAction,
  actor: { id: string; name: string },
  target: { id: string; name: string },
  detail: string,
): AuditEntry {
  const entry: AuditEntry = {
    id: uid('audit'),
    action,
    actorId: actor.id,
    actorName: actor.name,
    targetId: target.id,
    targetName: target.name,
    detail,
    createdAt: now(),
  };
  store.audit.unshift(entry);
  /* Hadkan 200 entri supaya localStorage tidak penuh. */
  if (store.audit.length > 200) store.audit.length = 200;
  return entry;
}

export function newUserId(): string {
  return uid('user');
}

/* ------------------------- SESI PRATONTON ------------------------- */

export function readSession(): PreviewSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY) ?? window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<PreviewSession>;
    if (!s || typeof s.userId !== 'string') return null;
    /* Peranan hanya dua nilai yang sah. */
    if (s.role !== 'ketua-editor' && s.role !== 'wartawan') return null;
    return {
      userId: s.userId,
      role: s.role,
      name: typeof s.name === 'string' ? s.name : '',
      signedInAt: typeof s.signedInAt === 'string' ? s.signedInAt : now(),
      remember: Boolean(s.remember),
    };
  } catch {
    return null;
  }
}

export function writeSession(session: PreviewSession): void {
  if (typeof window === 'undefined') return;
  const raw = JSON.stringify(session);
  if (session.remember) {
    window.localStorage.setItem(SESSION_KEY, raw);
    window.sessionStorage.removeItem(SESSION_KEY);
  } else {
    window.sessionStorage.setItem(SESSION_KEY, raw);
    window.localStorage.removeItem(SESSION_KEY);
  }
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SESSION_KEY);
  window.sessionStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event(SESSION_EVENT));
}

/** Status akaun yang dibenarkan untuk log masuk. */
export function bolehMasuk(status: UserStatus): boolean {
  return status === 'aktif';
}
