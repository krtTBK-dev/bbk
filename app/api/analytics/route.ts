import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENTS = new Set(['page_view','article_view','share','outbound_click']);

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ ok: false }, { status: 403 });
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > 4000) return NextResponse.json({ ok: false }, { status: 413 });
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const eventType = typeof body.eventType === 'string' ? body.eventType : '';
  const pagePath = typeof body.pagePath === 'string' ? body.pagePath : '';
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
  const articleSlug = typeof body.articleSlug === 'string' ? body.articleSlug : null;
  const platform = typeof body.platform === 'string' ? body.platform : null;
  if (!EVENTS.has(eventType) || !pagePath.startsWith('/') || pagePath.length > 500
      || pagePath.startsWith('/admin') || pagePath.startsWith('/api/')
      || !UUID.test(sessionId) || (articleSlug !== null && articleSlug.length > 180)
      || (platform !== null && platform.length > 40)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from('editorial_analytics_events').insert({
      event_type: eventType, page_path: pagePath, session_id: sessionId,
      article_slug: articleSlug, platform,
    });
    if (error) return NextResponse.json({ ok: false }, { status: 503 });
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}

export async function GET() {
  const auth = await requireEditorialApiEditor('analitik');
  if (auth.response) return auth.response;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await auth.editor.supabase.from('editorial_analytics_events')
    .select('event_type,page_path,article_slug,created_at')
    .gte('created_at', since).order('created_at', { ascending: false }).limit(5000);
  if (error) return NextResponse.json({ error: 'Data analitik tidak dapat dimuat.' }, { status: 503 });
  const events = data ?? [];
  const pages = new Map<string, number>();
  const articles = new Map<string, number>();
  const days = new Map<string, number>();
  let articleViews = 0, shares = 0, pageViews = 0;
  for (const event of events) {
    if (event.event_type === 'page_view') {
      pageViews++;
      pages.set(event.page_path, (pages.get(event.page_path) ?? 0) + 1);
      const day = String(event.created_at).slice(0,10);
      days.set(day, (days.get(day) ?? 0) + 1);
    }
    if (event.event_type === 'article_view') {
      articleViews++;
      if (event.article_slug) articles.set(event.article_slug, (articles.get(event.article_slug) ?? 0) + 1);
    }
    if (event.event_type === 'share') shares++;
  }
  return NextResponse.json({
    periodDays: 30, collected: events.length, pageViews, articleViews, shares,
    topPages: [...pages].map(([path, views]) => ({ path, views })).sort((a,b) => b.views-a.views).slice(0,10),
    topArticles: [...articles].map(([slug, views]) => ({ slug, views })).sort((a,b) => b.views-a.views).slice(0,10),
    dailyViews: [...days].sort(([a],[b]) => a.localeCompare(b)).map(([date, views]) => ({ date, views })),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
