'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { initialNewsroomState, categories } from '@/lib/data';
import { publicFallbackAnnouncements, publicFallbackArticles } from '@/lib/public-fallback';
import { isPublicArticle } from '@/lib/utils';
import type { AnalyticsEvent, Article, NewsroomState } from '@/lib/types';

/**
 * Public-only release context. Portal content is a checked-in, read-only
 * snapshot; this release has no editorial API, database, auth or write path.
 */
interface PublicNewsroomValue extends NewsroomState {
  hydrated: true;
  publishedArticles: Article[];
  trackEvent: (event: Pick<AnalyticsEvent, 'type' | 'articleId' | 'platform'>) => void;
}

const publicValue: PublicNewsroomValue = {
  ...initialNewsroomState,
  categories,
  articles: publicFallbackArticles,
  announcements: publicFallbackAnnouncements,
  hydrated: true,
  publishedArticles: publicFallbackArticles.filter((article) => isPublicArticle(article)),
  // Tracking is disabled for this public-only release.
  trackEvent: () => undefined,
};

const NewsroomContext = createContext<PublicNewsroomValue | null>(null);

export function NewsroomProvider({ children }: { children: ReactNode }) {
  return <NewsroomContext.Provider value={publicValue}>{children}</NewsroomContext.Provider>;
}

export function useNewsroom() {
  const value = useContext(NewsroomContext);
  if (!value) throw new Error('useNewsroom mesti digunakan di dalam NewsroomProvider.');
  return value;
}
