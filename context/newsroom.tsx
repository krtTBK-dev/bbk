'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { categories as defaultCategories, initialNewsroomState } from '@/lib/data';
import { publicFallbackAnnouncements, publicFallbackArticles } from '@/lib/public-fallback';
import { isPublicArticle, slugify, uid } from '@/lib/utils';
import { EDITORIAL_INITIAL_FETCH_TIMEOUT_MS, withEditorialFetchTimeout } from '@/lib/editorial-fetch-timeout';
import { formatEditorialApiError } from '@/lib/editorial/client-errors';
import type { AnalyticsEvent, Announcement, Article, ArticleInput, ArticleStatus, Assignment, AssignmentStatus, EditorialReview, MediaAsset, NewsCategory, NewsroomMessage, NewsroomState, PublicationSettings, Reporter } from '@/lib/types';

const backendEnabled = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function persistArticle(article: Article, review: EditorialReview, setError: (message: string) => void): Promise<Article | null> {
  if (!backendEnabled) { setError('Pangkalan data editorial belum dikonfigurasi. Perubahan tidak disimpan.'); return null; }
  try {
    const response = await fetch('/api/editorial/articles', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ article, review }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Perubahan artikel dan sejarah gagal disimpan.'));
    if (result.code !== 'SAVED' || !result.article) {
      throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan simpanan artikel; perubahan tidak dianggap berjaya.');
    }
    return result.article as Article;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Perubahan artikel gagal disimpan.';
    setError(message.startsWith('Ralat input:') || message.startsWith('Kegagalan pangkalan data:')
      ? message
      : `Kegagalan pangkalan data: ${message}`);
    return null;
  }
}

async function persistSiteContent(settings: PublicationSettings, announcements: Announcement[], setError: (message: string) => void): Promise<boolean> {
  if (!backendEnabled) { setError('Backend penerbitan belum dikonfigurasi.'); return false; }
  try {
    const response = await fetch('/api/editorial/site-content', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ settings, announcements }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Kandungan laman gagal disimpan.'));
    if (result.code !== 'SAVED') throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan simpanan kandungan laman.');
    setError('');
    return true;
  } catch (error) {
    setError(formatEditorialApiError(0, error instanceof Error ? error.message : undefined, 'Kandungan laman gagal disimpan.'));
    return false;
  }
}

async function persistCategory(category: NewsCategory, setError: (message: string) => void): Promise<NewsCategory | null> {
  try {
    const response = await fetch('/api/editorial/categories', {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ category }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Kategori gagal disimpan.'));
    if (result.code !== 'SAVED' || !result.category) throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan simpanan kategori.');
    return result.category as NewsCategory;
  } catch (error) {
    setError(formatEditorialApiError(0, error instanceof Error ? error.message : undefined, 'Kategori gagal disimpan.'));
    return null;
  }
}

async function deactivateCategoryRequest(id: string, setError: (message: string) => void): Promise<NewsCategory | null> {
  try {
    const response = await fetch('/api/editorial/categories', {
      method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Kategori gagal dinyahaktifkan.'));
    if (result.code !== 'SAVED' || !result.category) throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan penyahaktifan kategori.');
    return result.category as NewsCategory;
  } catch (error) {
    setError(formatEditorialApiError(0, error instanceof Error ? error.message : undefined, 'Kategori gagal dinyahaktifkan.'));
    return null;
  }
}

type PublishAction = 'now' | 'schedule' | 'draft' | 'archive' | 'retract';

export type BackendAvailability = 'disabled' | 'loading' | 'ready' | 'unavailable';
export type PublicContentSource = 'none' | 'snapshot' | 'supabase';

interface NewsroomContextValue extends NewsroomState {
  hydrated: boolean;
  backendAvailability: BackendAvailability;
  publicContentSource: PublicContentSource;
  storageError: string;
  storageConfigured: boolean | null;
  retryBackend: () => void;
  publishedArticles: Article[];
  saveCategory: (category: NewsCategory) => Promise<boolean>;
  deactivateCategory: (id: string) => Promise<boolean>;
  activeRole: 'editor' | 'reporter';
  activeReporterId: string;
  setActiveRole: (role: 'editor' | 'reporter') => void;
  setActiveReporterId: (id: string) => void;
  createAssignment: (input: Pick<Assignment, 'title' | 'reporterId' | 'category' | 'bureauId' | 'location' | 'coverageDate' | 'instructions' | 'priority'>) => void;
  updateAssignmentStatus: (id: string, status: AssignmentStatus) => void;
  saveReport: (input: ArticleInput, reporterId: string, submit: boolean, articleId?: string) => Promise<string | null>;
  updateArticle: (id: string, patch: Partial<Article>, note?: string) => Promise<boolean>;
  submitArticleForReview: (id: string, patch?: Partial<Article>) => Promise<boolean>;
  reviewArticle: (id: string, action: 'revision_requested' | 'approved' | 'rejected', note: string, patch?: Partial<Article>) => Promise<boolean>;
  publishArticle: (id: string, action: PublishAction, options?: { date?: string; reason?: string }) => Promise<boolean>;
  deleteArticle: (id: string, note: string) => Promise<boolean>;
  addAnnouncement: (input: Pick<Announcement, 'text' | 'articleSlug' | 'priority'>) => Promise<boolean>;
  toggleAnnouncement: (id: string) => Promise<boolean>;
  deleteAnnouncement: (id: string) => Promise<boolean>;
  addMedia: (asset: Omit<MediaAsset, 'id' | 'createdAt' | 'localOnly'>) => Promise<boolean>;
  uploadMedia: (asset: Omit<MediaAsset, 'id' | 'createdAt' | 'localOnly' | 'url'>, file: File, replaceId?: string) => Promise<MediaAsset | false>;
  deleteMedia: (id: string) => Promise<boolean>;
  trackEvent: (event: Pick<AnalyticsEvent, 'type' | 'articleId' | 'platform'>) => void;
  addMessage: (message: Pick<NewsroomMessage, 'type' | 'name' | 'contact' | 'subject' | 'message' | 'articleSlug' | 'attachments'>) => void;
  markMessageRead: (id: string) => void;
  updateSettings: (settings: Partial<PublicationSettings>) => Promise<boolean>;
  updateReporter: (id: string, patch: Partial<Reporter>) => void;
  /** Cipta rekod wartawan baharu (tanpa memadam apa-apa data editorial). */
  addReporter: (reporter: Omit<Reporter, 'role'>) => void;
  /**
   * Buang rekod wartawan daripada senarai aktif. Artikel, laporan, media dan
   * rekod editorial TIDAK disentuh: `reporterName` pada setiap artikel kekal
   * sebagai penulis asal, dan `reporterId` dibiarkan untuk arkib.
   */
  removeReporter: (id: string) => void;
  verifyBureauInformation: (verified: boolean) => void;
}

const NewsroomContext = createContext<NewsroomContextValue | null>(null);

function now() {
  return new Date().toISOString();
}

export function NewsroomProvider({ children, mode }: { children: ReactNode; mode: 'public' | 'editorial' | 'disabled' }) {
  // A checked-in public snapshot is a compatibility mode only while Supabase
  // is deliberately unconfigured. Once configured, do not render it during
  // loading or when the backend is unavailable; persisted Supabase data is the
  // only authoritative source for that deployment.
  const [state, setState] = useState<NewsroomState>(() => ({
    ...initialNewsroomState,
    categories: backendEnabled ? [] : defaultCategories,
    articles: backendEnabled ? [] : publicFallbackArticles,
    announcements: backendEnabled ? [] : publicFallbackAnnouncements,
  }));
  const [hydrated, setHydrated] = useState(!backendEnabled);
  const [backendAvailability, setBackendAvailability] = useState<BackendAvailability>(backendEnabled ? 'loading' : 'disabled');
  const [publicContentSource, setPublicContentSource] = useState<PublicContentSource>(backendEnabled ? 'none' : 'snapshot');
  const [storageError, setStorageError] = useState(backendEnabled ? '' : 'Backend belum aktif; portal menggunakan snapshot awam baca sahaja.');
  const [storageConfigured, setStorageConfigured] = useState<boolean | null>(backendEnabled ? null : false);
  const [retryCount, setRetryCount] = useState(0);
  const retryBackend = useCallback(() => {
    setBackendAvailability('loading');
    setStorageError('');
    setRetryCount((count) => count + 1);
  }, []);
  const [activeRole, setActiveRoleState] = useState<'editor' | 'reporter'>('editor');
  const [activeReporterId, setActiveReporterIdState] = useState('reporter-1');
  const mediaRef = useRef(state.media);
  const reviewsRef = useRef(state.reviews);
  const syncInFlightRef = useRef(false);
  const syncRunRef = useRef(0);

  useEffect(() => { mediaRef.current = state.media; }, [state.media]);
  useEffect(() => { reviewsRef.current = state.reviews; }, [state.reviews]);

  useEffect(() => {
    if (!backendEnabled || mode === 'disabled') {
      setHydrated(true);
      if (mode === 'disabled') setBackendAvailability('disabled');
      return;
    }
    let cancelled = false;
    let activeController: AbortController | null = null;
    const syncFromBackend = async () => {
      if (cancelled || syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      const syncRun = ++syncRunRef.current;
      const controller = new AbortController();
      activeController = controller;
      try {
        const { articlePayload, content, categoryPayload } = await withEditorialFetchTimeout(
          async (signal) => {
            if (mode === 'public') {
              const response = await fetch('/api/public/portal-content', { cache: 'no-store', signal });
              if (!response.ok) throw new Error('Kandungan awam portal tidak dapat dimuat.');
              const payload = await response.json() as {
                articles?: Article[];
                categories?: NewsCategory[];
                settings?: PublicationSettings;
                announcements?: Announcement[];
              };
              return {
                articlePayload: { articles: payload.articles },
                content: { settings: payload.settings, announcements: payload.announcements },
                categoryPayload: { categories: payload.categories },
              };
            }

            const [articleResponse, contentResponse, categoryResponse] = await Promise.all([
              fetch('/api/editorial/articles', { cache: 'no-store', signal }),
              fetch('/api/editorial/site-content', { cache: 'no-store', signal }),
              fetch('/api/editorial/categories', { cache: 'no-store', signal }),
            ]);
            if (!articleResponse.ok) throw new Error('Kandungan editorial Supabase tidak dapat dimuat.');
            if (!contentResponse.ok) throw new Error('Tetapan/pengumuman Supabase tidak dapat dimuat.');
            if (!categoryResponse.ok) throw new Error('Kategori editorial Supabase tidak dapat dimuat.');
            const [articles, siteContent, categories] = await Promise.all([
              articleResponse.json(), contentResponse.json(), categoryResponse.json(),
            ]);
            return {
              articlePayload: articles as { articles?: Article[] },
              content: siteContent as { settings?: PublicationSettings; announcements?: Announcement[] },
              categoryPayload: categories as { categories?: NewsCategory[] },
            };
          },
          EDITORIAL_INITIAL_FETCH_TIMEOUT_MS,
          controller.signal,
        );
        if (!Array.isArray(articlePayload.articles) || !content.settings || !Array.isArray(content.announcements)
            || !Array.isArray(categoryPayload.categories)) {
          throw new Error('Backend memulangkan struktur kandungan/kategori yang tidak sah; data terakhir dikekalkan.');
        }
        if (cancelled) return;
        setState((current) => ({
          ...current,
          // Successful Supabase responses are authoritative, including empty
          // article, category, and announcement lists.
          articles: articlePayload.articles!,
          categories: categoryPayload.categories!,
          settings: content.settings!,
          announcements: content.announcements!,
        }));
        setPublicContentSource('supabase');
        setBackendAvailability('ready');
        setStorageError('');
        if (mode === 'editorial') {
          try {
            const { mediaResponse, reviewResponse, mediaPayload, reviewPayload } = await withEditorialFetchTimeout(
              async (signal) => {
                const [mediaResponse, reviewResponse] = await Promise.all([
                  fetch('/api/editorial/media', { cache: 'no-store', signal }),
                  fetch('/api/editorial/reviews', { cache: 'no-store', signal }),
                ]);
                const [mediaPayload, reviewPayload] = await Promise.all([
                  mediaResponse.ok ? mediaResponse.json() : Promise.resolve(null),
                  reviewResponse.ok ? reviewResponse.json() : Promise.resolve(null),
                ]);
                return { mediaResponse, reviewResponse, mediaPayload, reviewPayload };
              },
              EDITORIAL_INITIAL_FETCH_TIMEOUT_MS,
              controller.signal,
            );
            if (mediaResponse.ok) {
              const payload = mediaPayload as { media?: MediaAsset[]; storageConfigured?: boolean };
              if (!Array.isArray(payload.media)) throw new Error('Backend memulangkan struktur pustaka media yang tidak sah.');
              const preserveLastMedia = payload.media.length === 0 && mediaRef.current.length > 0;
              if (!cancelled) {
                if (!preserveLastMedia) setState((current) => ({ ...current, media: payload.media! }));
                setStorageConfigured(payload.storageConfigured === true);
                if (preserveLastMedia) setStorageError('Backend memulangkan pustaka media kosong sedangkan media telah dimuatkan. Paparan terakhir dikekalkan.');
              }
            } else if (!cancelled) {
              setStorageConfigured(false);
              setStorageError('Perpustakaan media tidak tersedia; kandungan awam masih dimuatkan.');
            }
            if (reviewResponse.ok) {
              const payload = reviewPayload as { reviews?: EditorialReview[] };
              if (!Array.isArray(payload.reviews)) throw new Error('Backend memulangkan struktur sejarah editorial yang tidak sah.');
              const preserveLastReviews = payload.reviews.length === 0 && reviewsRef.current.length > 0;
              if (!cancelled && !preserveLastReviews) setState((current) => ({ ...current, reviews: payload.reviews! }));
              if (!cancelled && preserveLastReviews) setStorageError('Backend memulangkan sejarah editorial kosong sedangkan rekod telah dimuatkan. Paparan terakhir dikekalkan.');
            } else if (!cancelled) {
              setStorageError('Sejarah editorial tidak tersedia buat sementara.');
            }
          } catch (error) {
            if (!cancelled) {
              setStorageConfigured(false);
              setStorageError(error instanceof Error
                ? error.message
                : 'Perkhidmatan media/sejarah editor tidak tersedia; kandungan awam masih dimuatkan.');
            }
          }
        }
      } catch (error) {
        if (!cancelled) {
          // Keep the last successful in-memory state on any failed sync.
          setBackendAvailability('unavailable');
          if (mode === 'editorial') setStorageConfigured(false);
          setStorageError(error instanceof Error ? error.message : 'Supabase tidak dapat dicapai.');
        }
      } finally {
        if (activeController === controller) activeController = null;
        if (syncRunRef.current === syncRun) syncInFlightRef.current = false;
        if (!cancelled) setHydrated(true);
      }
    };
    void syncFromBackend();
    const timer = window.setInterval(() => { void syncFromBackend(); }, mode === 'public' ? 60_000 : 30_000);
    return () => {
      cancelled = true;
      syncRunRef.current += 1;
      syncInFlightRef.current = false;
      window.clearInterval(timer);
      activeController?.abort();
    };
  }, [retryCount, mode]);

  const setActiveRole = useCallback((role: 'editor' | 'reporter') => {
    setActiveRoleState(role);
  }, []);

  const setActiveReporterId = useCallback((id: string) => {
    setActiveReporterIdState(id);
    setActiveRoleState('reporter');
  }, []);

  const createAssignment: NewsroomContextValue['createAssignment'] = useCallback((input) => {
    const timestamp = now();
    setState((current) => ({ ...current, assignments: [{ ...input, id: uid('assignment'), status: 'new', createdAt: timestamp, updatedAt: timestamp }, ...current.assignments] }));
  }, []);

  const updateAssignmentStatus = useCallback((id: string, status: AssignmentStatus) => {
    setState((current) => ({ ...current, assignments: current.assignments.map((assignment) => assignment.id === id ? { ...assignment, status, updatedAt: now() } : assignment) }));
  }, []);

  const saveReport = useCallback(async (input: ArticleInput, reporterId: string, submit: boolean, articleId?: string) => {
    const timestamp = now();
    const id = articleId || uid('article');
    const reporter = state.reporters.find((item) => item.id === reporterId);
    const existing = state.articles.find((item) => item.id === id);
    const uniqueSlug = existing?.slug || `${slugify(input.title)}-${id.slice(-6)}`;
    const article: Article = {
      id, slug: uniqueSlug, title: input.title, summary: input.summary, body: input.body,
      category: input.category, bureauId: input.bureauId,
      reporterId: backendEnabled ? 'chief-editor' : reporterId,
      reporterName: backendEnabled ? 'Ketua Editor' : reporter?.name ?? 'Wartawan',
      heroImage: input.heroImage?.trim() ?? '',
      imageCredit: input.imageCredit?.trim() ?? '',
      additionalImages: input.additionalImages ?? existing?.additionalImages ?? [], coverageDate: input.coverageDate,
      createdAt: existing?.createdAt ?? timestamp, updatedAt: timestamp,
      status: submit ? 'pending_review' : 'draft', sources: input.sources,
      editorPick: existing?.editorPick ?? false, lead: existing?.lead ?? false,
      specialReport: existing?.specialReport ?? false, photoStory: existing?.photoStory ?? false,
      sponsored: existing?.sponsored ?? false, videoUrl: input.videoUrl, quote: existing?.quote,
      assignmentId: input.assignmentId || existing?.assignmentId, scheduledAt: existing?.scheduledAt,
      publishedAt: existing?.publishedAt, correctionNote: existing?.correctionNote,
      correctedAt: existing?.correctedAt, reviewNote: submit ? undefined : existing?.reviewNote,
    };
    const review: EditorialReview = {
      id: uid('review'), articleId: id, editorName: 'Ketua Editor',
      action: submit ? 'submitted' : 'edited',
      note: submit
        ? (existing?.status === 'revision' ? 'Pembetulan dihantar semula kepada editor.' : 'Laporan dihantar untuk semakan editor.')
        : (existing ? 'Draf dikemas kini.' : 'Draf baharu dicipta.'),
      createdAt: timestamp,
    };
    const saved = await persistArticle(article, review, setStorageError);
    if (!saved) return null;
    setState((current) => ({
      ...current,
      articles: existing ? current.articles.map((item) => item.id === id ? saved : item) : [saved, ...current.articles],
      reviews: [review, ...current.reviews],
      assignments: input.assignmentId ? current.assignments.map((assignment) => assignment.id === input.assignmentId ? { ...assignment, status: submit ? 'pending_review' : 'in_coverage', articleId: id, updatedAt: timestamp } : assignment) : current.assignments,
    }));
    setStorageError('');
    return id;
  }, [state]);

  const updateArticle = useCallback(async (id: string, patch: Partial<Article>, note = 'Kandungan dikemas kini oleh editor.') => {
    const timestamp = now();
    const changed = state.articles.find((article) => article.id === id);
    if (!changed) { setStorageError('Artikel tidak ditemui; tiada perubahan disimpan.'); return false; }
    const updated = { ...changed, ...patch, id: changed.id, updatedAt: timestamp };
    const review: EditorialReview = {
      id: uid('review'), articleId: id, editorName: 'Ketua Editor',
      action: patch.correctionNote ? 'corrected' : 'edited', note, createdAt: timestamp,
    };
    const saved = await persistArticle(updated, review, setStorageError);
    if (!saved) return false;
    setState((current) => ({ ...current, articles: current.articles.map((article) => article.id === id ? saved : article), reviews: [review, ...current.reviews] }));
    setStorageError('');
    return true;
  }, [state]);

  const submitArticleForReview: NewsroomContextValue['submitArticleForReview'] = useCallback(async (id, patch = {}) => {
    const timestamp = now();
    const changed = state.articles.find((article) => article.id === id);
    if (!changed) { setStorageError('Rekod editorial tidak ditemui: artikel tiada; tiada penghantaran dibuat.'); return false; }
    if (!['draft', 'revision'].includes(changed.status)) {
      setStorageError('Artikel tidak berada dalam status draf atau pembetulan; tiada penghantaran dibuat.');
      return false;
    }
    const updated: Article = { ...changed, ...patch, id: changed.id, status: 'pending_review', reviewNote: undefined, updatedAt: timestamp };
    const review: EditorialReview = {
      id: uid('review'), articleId: id, editorName: 'Ketua Editor', action: 'submitted',
      note: 'Artikel dihantar untuk semakan editorial oleh Ketua Editor.', createdAt: timestamp,
    };
    const saved = await persistArticle(updated, review, setStorageError);
    if (!saved) return false;
    setState((current) => ({ ...current, articles: current.articles.map((article) => article.id === id ? saved : article), reviews: [review, ...current.reviews] }));
    setStorageError('');
    return true;
  }, [state]);

  const reviewArticle: NewsroomContextValue['reviewArticle'] = useCallback(async (id, action, note, patch = {}) => {
    const timestamp = now();
    const changed = state.articles.find((article) => article.id === id);
    if (!changed) { setStorageError('Artikel tidak ditemui; tiada keputusan disimpan.'); return false; }
    const updated = { ...changed, ...patch, status: action === 'approved' ? 'approved' as const : 'revision' as const, reviewNote: note, updatedAt: timestamp };
    const review: EditorialReview = {
      id: uid('review'), articleId: id, editorName: 'Ketua Editor', action,
      note: note || (action === 'approved' ? 'Diluluskan editor.' : 'Pembetulan diperlukan.'), createdAt: timestamp,
    };
    const saved = await persistArticle(updated, review, setStorageError);
    if (!saved) return false;
    setState((current) => ({
      ...current,
      articles: current.articles.map((article) => article.id === id ? saved : article),
      assignments: current.assignments.map((assignment) => assignment.articleId === id ? { ...assignment, status: action === 'approved' ? 'approved' : 'revision', updatedAt: timestamp } : assignment),
      reviews: [review, ...current.reviews],
    }));
    setStorageError('');
    return true;
  }, [state]);

  const publishArticle: NewsroomContextValue['publishArticle'] = useCallback(async (id, action, options) => {
    const timestamp = now();
    const status: ArticleStatus = action === 'now' ? 'published' : action === 'schedule' ? 'scheduled' : action === 'draft' ? 'draft' : action === 'archive' ? 'archived' : 'retracted';
    const reviewAction: EditorialReview['action'] = action === 'now' ? 'published' : action === 'schedule' ? 'scheduled' : action === 'draft' ? 'edited' : action === 'archive' ? 'archived' : 'retracted';
    const note = options?.reason || (action === 'now' ? 'Diterbitkan oleh editor.' : action === 'schedule' ? `Dijadualkan pada ${options?.date}.` : action === 'draft' ? 'Disimpan semula sebagai draf.' : 'Status penerbitan dikemas kini.');
    const article = state.articles.find((item) => item.id === id);
    if (!article) { setStorageError('Artikel tidak ditemui; status tidak berubah.'); return false; }
    const clearingLead = action === 'archive' || action === 'retract' || action === 'draft';
    const updated: Article = { ...article, status, publishedAt: action === 'now' ? timestamp : action === 'draft' ? undefined : article.publishedAt, scheduledAt: action === 'schedule' ? options?.date : article.scheduledAt, lead: clearingLead ? false : article.lead, editorPick: clearingLead ? false : article.editorPick, reviewNote: options?.reason ?? article.reviewNote, updatedAt: timestamp };
    const review: EditorialReview = { id: uid('review'), articleId: id, editorName: 'Ketua Editor', action: reviewAction, note, createdAt: timestamp };
    const saved = await persistArticle(updated, review, setStorageError);
    if (!saved) return false;
    setState((current) => ({
      ...current,
      articles: current.articles.map((item) => item.id === id ? saved : item),
      assignments: current.assignments.map((assignment) => assignment.articleId === id && action === 'now' ? { ...assignment, status: 'completed', updatedAt: timestamp } : assignment),
      reviews: [review, ...current.reviews],
    }));
    setStorageError('');
    return true;
  }, [state]);

  const deleteArticle: NewsroomContextValue['deleteArticle'] = useCallback(async (id, note) => {
    try {
      const response = await fetch('/api/editorial/articles', {
        method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, note }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Artikel tidak dapat dipadam.'));
      if (result.ok !== true || result.code !== 'SAVED') {
        throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan pemadaman; artikel dikekalkan dalam paparan.');
      }
      setState((current) => ({ ...current, articles: current.articles.filter((article) => article.id !== id) }));
      setStorageError('');
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Artikel tidak dapat dipadam.';
      setStorageError(message.startsWith('Ralat input:') || message.startsWith('Kegagalan pangkalan data:') || message.startsWith('Rekod editorial tidak ditemui:')
        ? message
        : `Kegagalan pangkalan data: ${message}`);
      return false;
    }
  }, []);

  const addAnnouncement: NewsroomContextValue['addAnnouncement'] = useCallback(async (input) => {
    const announcement: Announcement = { ...input, id: uid('announcement'), active: true, createdAt: now() };
    const announcements = [announcement, ...state.announcements];
    if (!await persistSiteContent(state.settings, announcements, setStorageError)) return false;
    setState((current) => ({ ...current, announcements }));
    return true;
  }, [state.announcements, state.settings]);
  const toggleAnnouncement: NewsroomContextValue['toggleAnnouncement'] = useCallback(async (id) => {
    const existing = state.announcements.find((item) => item.id === id);
    if (!existing) { setStorageError('Rekod editorial tidak ditemui: pengumuman tiada dalam data backend yang dimuatkan.'); return false; }
    const announcements = state.announcements.map((item) => item.id === id ? { ...item, active: !item.active } : item);
    if (!await persistSiteContent(state.settings, announcements, setStorageError)) return false;
    setState((current) => ({ ...current, announcements }));
    setStorageError('');
    return true;
  }, [state.announcements, state.settings]);
  const deleteAnnouncement: NewsroomContextValue['deleteAnnouncement'] = useCallback(async (id) => {
    if (!state.announcements.some((item) => item.id === id)) { setStorageError('Rekod editorial tidak ditemui: pengumuman tiada dalam data backend yang dimuatkan.'); return false; }
    const announcements = state.announcements.filter((item) => item.id !== id);
    if (!await persistSiteContent(state.settings, announcements, setStorageError)) return false;
    setState((current) => ({ ...current, announcements }));
    setStorageError('');
    return true;
  }, [state.announcements, state.settings]);
  const saveCategory: NewsroomContextValue['saveCategory'] = useCallback(async (category) => {
    const saved = await persistCategory(category, setStorageError);
    if (!saved) return false;
    setState((current) => ({ ...current, categories: [...current.categories.filter((item) => item.id !== saved.id), saved].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)) }));
    setStorageError('');
    return true;
  }, []);
  const deactivateCategory: NewsroomContextValue['deactivateCategory'] = useCallback(async (id) => {
    const saved = await deactivateCategoryRequest(id, setStorageError);
    if (!saved) return false;
    setState((current) => ({ ...current, categories: current.categories.map((item) => item.id === id ? saved : item) }));
    setStorageError('');
    return true;
  }, []);
  const addMedia: NewsroomContextValue['addMedia'] = useCallback(async (asset) => {
    if (!backendEnabled) { setStorageError('Media tidak disimpan kerana backend editorial belum dikonfigurasi.'); return false; }
    const mediaAsset: MediaAsset = { ...asset, id: uid('media'), createdAt: now(), localOnly: false };
    try {
      const response = await fetch('/api/editorial/media', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(mediaAsset) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Media gagal disimpan.'));
      if (!result.asset || typeof result.asset.id !== 'string') throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan simpanan media.');
      setState((current) => ({ ...current, media: [result.asset as MediaAsset, ...current.media] }));
      setStorageError('');
      return true;
    } catch (error) {
      setStorageError(formatEditorialApiError(0, error instanceof Error ? error.message : undefined, 'Media gagal disimpan.'));
      return false;
    }
  }, []);

  const uploadMedia: NewsroomContextValue['uploadMedia'] = useCallback(async (asset, file, replaceId) => {
    if (!backendEnabled) { setStorageError('Muat naik media memerlukan backend editorial.'); return false; }
    const form = new FormData();
    form.set('file', file);
    Object.entries(asset).forEach(([key, value]) => form.set(key, String(value)));
    if (replaceId) form.set('replaceId', replaceId);
    try {
      const response = await fetch('/api/editorial/media', { method: 'POST', body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Muat naik media gagal.'));
      if (!result.asset || typeof result.asset.id !== 'string') throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan muat naik media.');
      setState((current) => ({
        ...current,
        media: replaceId
          ? current.media.map((item) => item.id === replaceId ? result.asset as MediaAsset : item)
          : [result.asset as MediaAsset, ...current.media],
      }));
      setStorageError('');
      return result.asset as MediaAsset;
    } catch (error) {
      setStorageError(formatEditorialApiError(0, error instanceof Error ? error.message : undefined, 'Muat naik media gagal.'));
      return false;
    }
  }, []);

  const deleteMedia = useCallback(async (id: string) => {
    try {
      const response = await fetch('/api/editorial/media', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(formatEditorialApiError(response.status, result.error, 'Media gagal dipadam di Supabase.'));
      if (result.ok !== true) throw new Error('Kegagalan pangkalan data: backend tidak mengesahkan pemadaman media.');
      setState((current) => ({ ...current, media: current.media.filter((asset) => asset.id !== id) }));
      setStorageError('');
      return true;
    } catch (error) {
      setStorageError(formatEditorialApiError(0, error instanceof Error ? error.message : undefined, 'Media gagal dipadam.'));
      return false;
    }
  }, []);

  const trackEvent: NewsroomContextValue['trackEvent'] = useCallback((event) => {
    if (typeof window === 'undefined' || window.location.pathname.startsWith('/admin')) return;
    try {
      const key = 'bbk-reader-session-v1';
      let sessionId = window.localStorage.getItem(key);
      if (!sessionId) {
        sessionId = window.crypto.randomUUID();
        window.localStorage.setItem(key, sessionId);
      }
      const article = event.articleId
        ? state.articles.find((item) => item.id === event.articleId)
        : undefined;
      const eventType = event.type === 'share' ? 'share'
        : event.type === 'outbound_click' ? 'outbound_click'
        : article ? 'article_view' : 'page_view';
      void fetch('/api/analytics', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventType,
          pagePath: window.location.pathname.slice(0, 500),
          articleSlug: article?.slug ?? null,
          sessionId,
          platform: event.platform ?? (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'mobile' : 'desktop'),
        }),
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // Analytics is non-blocking; a privacy/storage failure never interrupts reading or sharing.
    }
  }, [state.articles]);

  const addMessage: NewsroomContextValue['addMessage'] = useCallback((message) => {
    setState((current) => ({ ...current, messages: [{ ...message, id: uid('message'), createdAt: now(), read: false }, ...current.messages] }));
  }, []);
  const markMessageRead = useCallback((id: string) => setState((current) => ({ ...current, messages: current.messages.map((message) => message.id === id ? { ...message, read: true } : message) })), []);
  const updateSettings: NewsroomContextValue['updateSettings'] = useCallback(async (patch) => {
    const settings = { ...state.settings, ...patch };
    if (!await persistSiteContent(settings, state.announcements, setStorageError)) return false;
    setState((current) => ({ ...current, settings }));
    return true;
  }, [state.settings, state.announcements]);
  const updateReporter = useCallback((id: string, patch: Partial<Reporter>) => {
    setState((current) => ({
      ...current,
      reporters: current.reporters.map((reporter) => reporter.id === id ? { ...reporter, ...patch } : reporter),
      articles: current.articles.map((article) => article.reporterId === id ? { ...article, reporterName: patch.name ?? article.reporterName } : article),
    }));
  }, []);
  const addReporter: NewsroomContextValue['addReporter'] = useCallback((reporter) => {
    setState((current) => {
      if (current.reporters.some((item) => item.id === reporter.id)) return current;
      return { ...current, reporters: [...current.reporters, { ...reporter, role: 'reporter' as const }] };
    });
  }, []);
  const removeReporter: NewsroomContextValue['removeReporter'] = useCallback((id) => {
    /* Hanya senarai wartawan diubah. `articles`, `media`, `messages` dan
       sejarah editorial dibiarkan — penulis asal kekal pada setiap artikel. */
    setState((current) => ({ ...current, reporters: current.reporters.filter((reporter) => reporter.id !== id) }));
  }, []);
  const verifyBureauInformation = useCallback((verified: boolean) => setState((current) => ({ ...current, bureaus: current.bureaus.map((bureau) => ({ ...bureau, verified })), settings: { ...current.settings, organizationVerified: verified } })), []);
  const publishedArticles = useMemo(() => state.articles.filter((article) => isPublicArticle(article)).sort((a, b) => new Date(b.publishedAt!).getTime() - new Date(a.publishedAt!).getTime()), [state.articles]);

  const value: NewsroomContextValue = {
    ...state, hydrated, backendAvailability, publicContentSource, storageError, storageConfigured, retryBackend, publishedArticles, activeRole, activeReporterId, setActiveRole, setActiveReporterId,
    createAssignment, updateAssignmentStatus, saveReport, updateArticle, submitArticleForReview, reviewArticle, publishArticle, deleteArticle,
    addAnnouncement, toggleAnnouncement, deleteAnnouncement, saveCategory, deactivateCategory, addMedia, uploadMedia, deleteMedia, trackEvent, addMessage, markMessageRead,
    updateSettings, updateReporter, addReporter, removeReporter, verifyBureauInformation,
  };

  return <NewsroomContext.Provider value={value}>{children}</NewsroomContext.Provider>;
}

export function useNewsroom() {
  const context = useContext(NewsroomContext);
  if (!context) throw new Error('useNewsroom mesti digunakan dalam NewsroomProvider');
  return context;
}
