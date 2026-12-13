'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

function getSessionId() {
  try {
    const key = 'bbk-reader-session-v1';
    let value = window.localStorage.getItem(key);
    if (!value) {
      value = window.crypto.randomUUID();
      window.localStorage.setItem(key, value);
    }
    return value;
  } catch {
    return null;
  }
}

export function AnalyticsTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin') || pathname.startsWith('/api/') || pathname.startsWith('/journalist') || pathname.startsWith('/login') || pathname.startsWith('/auth/')) return;
    const sessionId = getSessionId();
    if (!sessionId) return;
    const articleSlug = pathname.startsWith('/berita/') ? pathname.split('/')[2] : null;
    const payload = {
      eventType: articleSlug ? 'article_view' : 'page_view',
      pagePath: pathname.slice(0, 500),
      articleSlug,
      sessionId,
      referrer: document.referrer.slice(0, 1000),
      utmSource: new URLSearchParams(window.location.search).get('utm_source')?.slice(0, 100) ?? null,
    };
    void fetch('/api/analytics', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  }, [pathname]);
  return null;
}
