'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { initialNewsroomState } from '@/lib/data';
import { isPublicArticle, slugify, uid } from '@/lib/utils';
import type { AnalyticsEvent, Announcement, Article, ArticleInput, ArticleStatus, Assignment, AssignmentStatus, EditorialReview, MediaAsset, NewsroomMessage, NewsroomState, PublicationSettings, Reporter } from '@/lib/types';

const STORAGE_KEY = 'bbk-newsroom-v19';   // v14: seed kini termasuk 4 laporan rasmi KRT
/**
 * PEMBERSIHAN ARKIB DEMO
 * ----------------------
 * Semua artikel demo generik (17) dan artikel kajian sumber awam (6) serta
 * rekod KRT (6) telah dibuang daripada seed atas arahan editor: portal hanya
 * memaparkan kandungan berkaitan Bukit Kepayang.
 *
 * Pelayar yang pernah membuka portal masih menyimpan senarai lama dalam
 * localStorage. Tanpa langkah ini, mereka akan terus melihat kandungan lama
 * walaupun fail seed sudah dibersihkan.
 *
 * Artikel yang DICIPTA EDITOR (`demo: false` DAN tiada `recordKind`) TIDAK
 * disentuh — suntingan pengguna tidak hilang.
 */
const SESSION_KEY = 'bbk-demo-session';
const backendEnabled = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function persistArticle(article: Article, setError: (message: string) => void) {
  if (!backendEnabled) return;
  try {
    const response = await fetch('/api/editorial/articles', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(article) });
    if (!response.ok) { const result = await response.json().catch(() => ({})); throw new Error(result.error || 'Backend menolak perubahan artikel.'); }
    const result = await response.json();
    return result.article as Article;
  } catch (error) { setError(error instanceof Error ? error.message : 'Artikel tidak dapat disegerakkan ke Supabase.'); }
}


type PublishAction = 'now' | 'schedule' | 'draft' | 'archive' | 'retract';

async function persistReview(review: EditorialReview, setError: (message: string) => void) {
  if (!backendEnabled) return;
  try {
    const response = await fetch('/api/editorial/reviews', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(review) });
    if (!response.ok) { const result = await response.json().catch(() => ({})); throw new Error(result.error || 'Sejarah editorial gagal disimpan.'); }
  } catch (error) { setError(error instanceof Error ? error.message : 'Sejarah editorial gagal disimpan.'); }
}

async function persistEditorialChange(article: Article, review: EditorialReview, setError: (message: string) => void) {
  const saved = await persistArticle(article, setError);
  if (saved) await persistReview(review, setError);
}

interface NewsroomContextValue extends NewsroomState {
  hydrated: boolean;
  storageError: string;
  publishedArticles: Article[];
  activeRole: 'editor' | 'reporter';
  activeReporterId: string;
  setActiveRole: (role: 'editor' | 'reporter') => void;
  setActiveReporterId: (id: string) => void;
  createAssignment: (input: Pick<Assignment, 'title' | 'reporterId' | 'category' | 'bureauId' | 'location' | 'coverageDate' | 'instructions' | 'priority'>) => void;
  updateAssignmentStatus: (id: string, status: AssignmentStatus) => void;
  saveReport: (input: ArticleInput, reporterId: string, submit: boolean, articleId?: string) => string;
  updateArticle: (id: string, patch: Partial<Article>, note?: string) => void;
  reviewArticle: (id: string, action: 'revision_requested' | 'approved' | 'rejected', note: string) => void;
  publishArticle: (id: string, action: PublishAction, options?: { date?: string; reason?: string }) => void;
  addAnnouncement: (input: Pick<Announcement, 'text' | 'articleSlug' | 'priority'>) => void;
  toggleAnnouncement: (id: string) => void;
  deleteAnnouncement: (id: string) => void;
  addMedia: (asset: Omit<MediaAsset, 'id' | 'createdAt' | 'localOnly'>) => void;
  deleteMedia: (id: string) => void;
  trackEvent: (event: Pick<AnalyticsEvent, 'type' | 'articleId' | 'platform'>) => void;
  addMessage: (message: Pick<NewsroomMessage, 'type' | 'name' | 'contact' | 'subject' | 'message' | 'articleSlug' | 'attachments'>) => void;
  markMessageRead: (id: string) => void;
  updateSettings: (settings: Partial<PublicationSettings>) => void;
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
  resetDemo: () => void;
  /** Padam artikel secara kekal daripada senarai. Seed asal tidak akan muncul semula. */
  deleteArticle: (id: string) => void;
  /** Pulihkan artikel yang dipadam kembali ke senarai (jika masih dalam seed). */
  restoreDeletedArticles: () => void;
  /** Senarai id artikel yang editor padam secara kekal. */
  deletedArticleIds: string[];
}

const NewsroomContext = createContext<NewsroomContextValue | null>(null);

function now() {
  return new Date().toISOString();
}

export function NewsroomProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<NewsroomState>(initialNewsroomState);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [activeRole, setActiveRoleState] = useState<'editor' | 'reporter'>('editor');
  const [activeReporterId, setActiveReporterIdState] = useState('reporter-1');
  const [deletedArticleIds, setDeletedArticleIds] = useState<string[]>([]);

  useEffect(() => {
    if (backendEnabled) {
      let cancelled = false;
      const syncFromBackend = async () => {
        try {
          const response = await fetch('/api/editorial/articles', { cache: 'no-store' });
          if (!response.ok) throw new Error('Kandungan editorial Supabase tidak dapat dimuat.');
          const { articles, deletedIds }: { articles: Article[]; deletedIds?: string[] } = await response.json();
          if (cancelled) return;
          const hidden = new Set(deletedIds ?? []);
          setDeletedArticleIds([...hidden]);
          setState((current) => {
            const remoteIds = new Set(articles.map((article) => article.id));
            const seeds = current.articles.filter((article) => !hidden.has(article.id) && !remoteIds.has(article.id));
            return { ...current, articles: [...articles, ...seeds] };
          });
          if (window.location.pathname.startsWith('/admin')) {
            const [mediaResponse, reviewResponse] = await Promise.all([
              fetch('/api/editorial/media', { cache: 'no-store' }),
              fetch('/api/editorial/reviews', { cache: 'no-store' }),
            ]);
            if (mediaResponse.ok) {
              const { media } = await mediaResponse.json();
              if (!cancelled) setState((current) => ({ ...current, media }));
            }
            if (reviewResponse.ok) {
              const { reviews } = await reviewResponse.json();
              if (!cancelled) setState((current) => ({ ...current, reviews }));
            }
          }
          setStorageError('');
        } catch (error) {
          if (!cancelled) setStorageError(error instanceof Error ? error.message : 'Supabase tidak dapat dicapai.');
        } finally {
          if (!cancelled) setHydrated(true);
        }
      };
      void syncFromBackend();
      const timer = window.setInterval(() => { void syncFromBackend(); }, 30_000);
      return () => { cancelled = true; window.clearInterval(timer); };
    }
    try {
      /**
       * HANYA kunci semasa dibaca. Kunci lama (v1–v10) TIDAK dibaca langsung
       * kerana ia mengandungi arkib demo yang telah dibuang. Membacanya hanya
       * membuka jalan untuk kandungan lama muncul semula.
       */
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as NewsroomState;
        const merged = { ...initialNewsroomState, ...parsed };
        /**
         * PEMBETULAN PENTING — JANGAN PERCAYA STATE TERSIMPAN
         * ---------------------------------------------------
         * Versi terdahulu menggabungkan (`{...seed, ...parsed}`) dan kemudian
         * menapis. Cara itu membenarkan sisa kandungan lama (artikel demo
         * generik, pengumuman "Contoh pengumuman: Ikuti liputan gotong-royong",
         * ulasan, tugasan) terus dirender jika mana-mana satu langkah gagal —
         * itulah sebabnya pelayar pengguna masih menunjukkan laman lama
         * walaupun pelayan sudah menyajikan data baharu.
         *
         * SEKARANG: artikel diambil daripada SEED SAHAJA, ditambah artikel
         * yang editor cipta sendiri. Tiada laluan lain. Data lama tidak boleh
         * bocor ke paparan.
         */
        const currentSeedIds = new Set(initialNewsroomState.articles.map((article) => article.id));

        /**
         * (a) Artikel: seed + artikel editor. Selain itu dibuang.
         *
         * PEMBETULAN v13 — penapis lama menggunakan `!article.demo`. Semua
         * artikel SEED membawa bendera `demo: true` (kerana ia memang bahan
         * demonstrasi). Jika editor menyunting mana-mana artikel seed dan
         * versi yang disimpan itu masuk ke cabang `editorArticles` (kerana
         * id-nya tidak lagi sepadan, atau kerana `currentSeedIds` tidak
         * mengandunginya), ia terus DITOLAK — jadi suntingan editor hilang.
         *
         * Penapis yang betul: kunci pada identiti, bukan pada bendera demo.
         *   - id seed semasa            → bukan artikel editor (dikendalikan di (b))
         *   - artikel editor bercakap   → dibuang (pelayar menyimpan draf wartawan)
         *   - rekod KRT lama            → dibuang (sudah tidak wujud dalam sistem)
         */
        const editorArticles = (parsed.articles ?? []).filter(
          (article) => !currentSeedIds.has(article.id) && !article.recordKind,
        );
        merged.articles = [...initialNewsroomState.articles, ...editorArticles];

        /** (b) Artikel yang editor ubah daripada seed: kekalkan suntingan teks + status. */
        merged.articles = merged.articles.map((article) => {
          const savedArticle = (parsed.articles ?? []).find((item) => item.id === article.id);
          if (!savedArticle) return article;
          return {
            ...article,
            title: savedArticle.title ?? article.title,
            summary: savedArticle.summary ?? article.summary,
            body: savedArticle.body ?? article.body,
            status: savedArticle.status ?? article.status,
            ...(savedArticle.publishedAt ? { publishedAt: savedArticle.publishedAt } : {}),
            editorPick: typeof savedArticle.editorPick === 'boolean' ? savedArticle.editorPick : article.editorPick,
            lead: typeof savedArticle.lead === 'boolean' ? savedArticle.lead : article.lead,
          };
        });

        /** (c) Pengumuman & biro: SEED sahaja, ditambah pengumuman editor. */
        const seedAnnouncementIds = new Set(initialNewsroomState.announcements.map((item) => item.id));
        const editorAnnouncements = (merged.announcements ?? []).filter((item) => !seedAnnouncementIds.has(item.id));
        merged.announcements = [...initialNewsroomState.announcements, ...editorAnnouncements];
        merged.bureaus = initialNewsroomState.bureaus;

        /** (d) Ulasan, tugasan, analitik: hanya yang merujuk artikel yang masih wujud. */
        merged.reviews = (merged.reviews ?? []).filter((review) => currentSeedIds.has(review.articleId));
        merged.assignments = (merged.assignments ?? []).filter(
          (assignment) => !assignment.articleId || currentSeedIds.has(assignment.articleId),
        );
        merged.analytics = (merged.analytics ?? []).filter(
          (event) => !event.articleId || currentSeedIds.has(event.articleId),
        );
        /** (e) Mesej & media editorial dikekalkan sepenuhnya. */

        setState(merged);
      }
      const session = localStorage.getItem(SESSION_KEY);
      if (session) {
        const parsed = JSON.parse(session) as { role?: 'editor' | 'reporter'; reporterId?: string };
        if (parsed.role) setActiveRoleState(parsed.role);
        if (parsed.reporterId) setActiveReporterIdState(parsed.reporterId);
      }
    } catch {
      setStorageError('Data tempatan tidak dapat dibaca. Data demonstrasi asal digunakan.');
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated || backendEnabled) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setStorageError('');
    } catch {
      setStorageError('Storan pelayar penuh. Perubahan terakhir mungkin tidak kekal; gunakan gambar yang lebih kecil.');
    }
  }, [state, hydrated]);

  useEffect(() => {
    if (!hydrated || backendEnabled) return;
    const publishDue = () => {
      setState((current) => {
        const due = current.articles.filter((article) => article.status === 'scheduled' && article.scheduledAt && new Date(article.scheduledAt).getTime() <= Date.now());
        if (!due.length) return current;
        const timestamp = now();
        return {
          ...current,
          articles: current.articles.map((article) => due.some((item) => item.id === article.id)
            ? { ...article, status: 'published' as ArticleStatus, publishedAt: article.scheduledAt, updatedAt: timestamp }
            : article),
          reviews: [...current.reviews, ...due.map((article) => ({ id: uid('review'), articleId: article.id, editorName: 'Penjadual tempatan', action: 'published' as const, note: 'Jadual diproses semasa aplikasi dibuka pada peranti ini.', createdAt: timestamp }))],
        };
      });
    };
    publishDue();
    const timer = window.setInterval(publishDue, 60_000);
    return () => window.clearInterval(timer);
  }, [hydrated]);

  const setActiveRole = useCallback((role: 'editor' | 'reporter') => {
    setActiveRoleState(role);
    if (!backendEnabled) localStorage.setItem(SESSION_KEY, JSON.stringify({ role, reporterId: activeReporterId }));
  }, [activeReporterId]);

  const setActiveReporterId = useCallback((id: string) => {
    setActiveReporterIdState(id);
    if (!backendEnabled) localStorage.setItem(SESSION_KEY, JSON.stringify({ role: 'reporter', reporterId: id }));
    setActiveRoleState('reporter');
  }, []);

  const createAssignment: NewsroomContextValue['createAssignment'] = useCallback((input) => {
    const timestamp = now();
    setState((current) => ({ ...current, assignments: [{ ...input, id: uid('assignment'), status: 'new', createdAt: timestamp, updatedAt: timestamp }, ...current.assignments] }));
  }, []);

  const updateAssignmentStatus = useCallback((id: string, status: AssignmentStatus) => {
    setState((current) => ({ ...current, assignments: current.assignments.map((assignment) => assignment.id === id ? { ...assignment, status, updatedAt: now() } : assignment) }));
  }, []);

  const saveReport = useCallback((input: ArticleInput, reporterId: string, submit: boolean, articleId?: string) => {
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
      heroImage: input.heroImage || '/images/ruang-komuniti.jpg',
      imageCredit: input.imageCredit || 'Kredit gambar belum ditetapkan',
      additionalImages: existing?.additionalImages ?? [], coverageDate: input.coverageDate,
      createdAt: existing?.createdAt ?? timestamp, updatedAt: timestamp,
      status: submit ? 'pending_review' : 'draft', sources: input.sources,
      editorPick: existing?.editorPick ?? false, lead: existing?.lead ?? false,
      specialReport: existing?.specialReport ?? false, photoStory: existing?.photoStory ?? false,
      sponsored: existing?.sponsored ?? false, videoUrl: input.videoUrl, quote: existing?.quote,
      assignmentId: input.assignmentId || existing?.assignmentId, scheduledAt: existing?.scheduledAt,
      publishedAt: existing?.publishedAt, correctionNote: existing?.correctionNote,
      correctedAt: existing?.correctedAt, reviewNote: submit ? undefined : existing?.reviewNote, demo: false,
    };
    const review: EditorialReview | null = submit ? {
      id: uid('review'), articleId: id, editorName: backendEnabled ? 'Ketua Editor' : reporter?.name ?? 'Wartawan',
      action: 'submitted', note: existing?.status === 'revision' ? 'Pembetulan dihantar semula kepada editor.' : 'Laporan dihantar untuk semakan editor.', createdAt: timestamp,
    } : null;
    if (review) void persistEditorialChange(article, review, setStorageError);
    else void persistArticle(article, setStorageError);
    setState((current) => ({
      ...current,
      articles: existing ? current.articles.map((item) => item.id === id ? article : item) : [article, ...current.articles],
      reviews: review ? [review, ...current.reviews] : current.reviews,
      assignments: input.assignmentId ? current.assignments.map((assignment) => assignment.id === input.assignmentId ? { ...assignment, status: submit ? 'pending_review' : 'in_coverage', articleId: id, updatedAt: timestamp } : assignment) : current.assignments,
    }));
    return id;
  }, [state]);

  const updateArticle = useCallback((id: string, patch: Partial<Article>, note = 'Kandungan dikemas kini oleh editor.') => {
    const timestamp = now();
    const changed = state.articles.find((article) => article.id === id);
    const updated = changed ? { ...changed, ...patch, id: changed.id, updatedAt: timestamp } : undefined;
    const review: EditorialReview | undefined = changed ? {
      id: uid('review'), articleId: id, editorName: backendEnabled ? 'Ketua Editor' : state.settings.editorName,
      action: patch.correctionNote ? 'corrected' : 'edited', note, createdAt: timestamp,
    } : undefined;
    if (updated && review) void persistEditorialChange(updated, review, setStorageError);
    setState((current) => ({
      ...current,
      articles: current.articles.map((article) => article.id === id ? { ...article, ...patch, id: article.id, updatedAt: timestamp } : article),
      reviews: review ? [review, ...current.reviews] : current.reviews,
    }));
  }, [state]);

  const reviewArticle: NewsroomContextValue['reviewArticle'] = useCallback((id, action, note) => {
    const timestamp = now();
    const changed = state.articles.find((article) => article.id === id);
    const updated = changed ? { ...changed, status: action === 'approved' ? 'approved' as const : 'revision' as const, reviewNote: note, updatedAt: timestamp } : undefined;
    const review: EditorialReview | undefined = changed ? {
      id: uid('review'), articleId: id, editorName: backendEnabled ? 'Ketua Editor' : state.settings.editorName,
      action, note: note || (action === 'approved' ? 'Diluluskan editor.' : 'Pembetulan diperlukan.'), createdAt: timestamp,
    } : undefined;
    if (updated && review) void persistEditorialChange(updated, review, setStorageError);
    setState((current) => ({
      ...current,
      articles: current.articles.map((article) => article.id === id ? { ...article, status: action === 'approved' ? 'approved' : 'revision', reviewNote: note, updatedAt: timestamp } : article),
      assignments: current.assignments.map((assignment) => assignment.articleId === id ? { ...assignment, status: action === 'approved' ? 'approved' : 'revision', updatedAt: timestamp } : assignment),
      reviews: review ? [review, ...current.reviews] : current.reviews,
    }));
  }, [state]);

  const publishArticle: NewsroomContextValue['publishArticle'] = useCallback((id, action, options) => {
    const timestamp = now();
    const status: ArticleStatus = action === 'now' ? 'published' : action === 'schedule' ? 'scheduled' : action === 'draft' ? 'draft' : action === 'archive' ? 'archived' : 'retracted';
    const reviewAction: EditorialReview['action'] = action === 'now' ? 'published' : action === 'schedule' ? 'scheduled' : action === 'draft' ? 'edited' : action === 'archive' ? 'archived' : 'retracted';
    const note = options?.reason || (action === 'now' ? 'Diterbitkan oleh editor.' : action === 'schedule' ? `Dijadualkan pada ${options?.date}.` : action === 'draft' ? 'Disimpan semula sebagai draf.' : 'Status penerbitan dikemas kini.');
    const article = state.articles.find((item) => item.id === id);
    const clearingLead = action === 'archive' || action === 'retract' || action === 'draft';
    const updated = article ? { ...article, status, publishedAt: action === 'now' ? timestamp : article.publishedAt, scheduledAt: action === 'schedule' ? options?.date : article.scheduledAt, lead: clearingLead ? false : article.lead, editorPick: clearingLead ? false : article.editorPick, reviewNote: options?.reason ?? article.reviewNote, updatedAt: timestamp } : undefined;
    const review: EditorialReview | undefined = article ? {
      id: uid('review'), articleId: id, editorName: backendEnabled ? 'Ketua Editor' : state.settings.editorName,
      action: reviewAction, note, createdAt: timestamp,
    } : undefined;
    if (updated && review) void persistEditorialChange(updated, review, setStorageError);
    setState((current) => ({
      ...current,
      articles: current.articles.map((item) => item.id === id && updated ? updated : item),
      assignments: current.assignments.map((assignment) => assignment.articleId === id && action === 'now' ? { ...assignment, status: 'completed', updatedAt: timestamp } : assignment),
      reviews: review ? [review, ...current.reviews] : current.reviews,
    }));
  }, [state]);

  const addAnnouncement: NewsroomContextValue['addAnnouncement'] = useCallback((input) => {
    setState((current) => ({ ...current, announcements: [{ ...input, id: uid('announcement'), active: true, createdAt: now() }, ...current.announcements] }));
  }, []);
  const toggleAnnouncement = useCallback((id: string) => setState((current) => ({ ...current, announcements: current.announcements.map((item) => item.id === id ? { ...item, active: !item.active } : item) })), []);
  const deleteAnnouncement = useCallback((id: string) => setState((current) => ({ ...current, announcements: current.announcements.filter((item) => item.id !== id) })), []);
  const addMedia: NewsroomContextValue['addMedia'] = useCallback((asset) => {
    const saved = { ...asset, id: uid('media'), createdAt: now(), localOnly: !backendEnabled };
    setState((current) => ({ ...current, media: [saved, ...current.media] }));
    if (backendEnabled) void fetch('/api/editorial/media', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(saved) }).then(async (response) => { if (!response.ok) { const result = await response.json(); throw new Error(result.error || 'Media gagal disimpan.'); } }).catch((error: unknown) => setStorageError(error instanceof Error ? error.message : 'Media gagal disimpan.'));
  }, []);
  const deleteMedia = useCallback((id: string) => {
    setState((current) => ({ ...current, media: current.media.filter((asset) => asset.id !== id) }));
    if (backendEnabled) void fetch('/api/editorial/media', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) }).then((response) => { if (!response.ok) throw new Error('Media gagal dipadam di Supabase.'); }).catch((error: unknown) => setStorageError(error instanceof Error ? error.message : 'Media gagal dipadam.'));
  }, []);

  const trackEvent: NewsroomContextValue['trackEvent'] = useCallback((event) => {
    try {
      let readerId = localStorage.getItem('bbk-reader-id');
      if (!readerId) {
        readerId = uid('reader');
        localStorage.setItem('bbk-reader-id', readerId);
      }
      const source = document.referrer ? new URL(document.referrer).hostname : 'langsung/tempatan';
      setState((current) => ({ ...current, analytics: [...current.analytics.slice(-4999), { ...event, id: uid('event'), readerId, source, createdAt: now() }] }));
    } catch {
      // Analytics is optional and must never block reading.
    }
  }, []);

  const addMessage: NewsroomContextValue['addMessage'] = useCallback((message) => {
    setState((current) => ({ ...current, messages: [{ ...message, id: uid('message'), createdAt: now(), read: false }, ...current.messages] }));
  }, []);
  const markMessageRead = useCallback((id: string) => setState((current) => ({ ...current, messages: current.messages.map((message) => message.id === id ? { ...message, read: true } : message) })), []);
  const updateSettings = useCallback((settings: Partial<PublicationSettings>) => setState((current) => ({ ...current, settings: { ...current.settings, ...settings } })), []);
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
  const deleteArticle: NewsroomContextValue['deleteArticle'] = useCallback((id) => {
    setState((current) => ({ ...current, articles: current.articles.filter((article) => article.id !== id) }));
    if (backendEnabled) void fetch('/api/editorial/articles', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) }).then((response) => { if (!response.ok) throw new Error('Pemadaman Supabase gagal.'); }).catch((error: unknown) => setStorageError(error instanceof Error ? error.message : 'Pemadaman gagal.'));
    setDeletedArticleIds((current) => {
      const next = current.includes(id) ? current : [...current, id];
      if (!backendEnabled) try { localStorage.setItem('bbk-deleted-seed-ids', JSON.stringify(next)); } catch { /* storan tidak tersedia */ }
      return next;
    });
  }, []);

  const restoreDeletedArticles: NewsroomContextValue['restoreDeletedArticles'] = useCallback(() => {
    setState((current) => {
      const existing = new Set(current.articles.map((article) => article.id));
      const restored = initialNewsroomState.articles.filter((article) => !existing.has(article.id));
      return { ...current, articles: [...restored, ...current.articles] };
    });
    setDeletedArticleIds([]);
    try { localStorage.removeItem('bbk-deleted-seed-ids'); } catch { /* storan tidak tersedia */ }
  }, []);

  const resetDemo = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(initialNewsroomState);
  }, []);

  const publishedArticles = useMemo(() => state.articles.filter((article) => isPublicArticle(article)).sort((a, b) => new Date(b.publishedAt!).getTime() - new Date(a.publishedAt!).getTime()), [state.articles]);

  const value: NewsroomContextValue = {
    ...state, hydrated, storageError, publishedArticles, activeRole, activeReporterId, setActiveRole, setActiveReporterId,
    createAssignment, updateAssignmentStatus, saveReport, updateArticle, reviewArticle, publishArticle,
    addAnnouncement, toggleAnnouncement, deleteAnnouncement, addMedia, deleteMedia, trackEvent, addMessage, markMessageRead,
    deleteArticle, restoreDeletedArticles, deletedArticleIds,
    updateSettings, updateReporter, addReporter, removeReporter, verifyBureauInformation, resetDemo,
  };

  return <NewsroomContext.Provider value={value}>{children}</NewsroomContext.Provider>;
}

export function useNewsroom() {
  const context = useContext(NewsroomContext);
  if (!context) throw new Error('useNewsroom mesti digunakan dalam NewsroomProvider');
  return context;
}
