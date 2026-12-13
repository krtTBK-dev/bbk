import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENTS = new Set(['page_view','article_view','share','outbound_click']);
const SOURCES = new Set(['direct','facebook','instagram','whatsapp','google','bing','youtube','x','other','unknown']);
const DAYS = new Set([7,30,90]);

function normalizeSource(value: string | null, referrerHost: string | null): string {
  const candidate = (value ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0].replace(/^www\./, '');
  if (candidate) {
    if (candidate.includes('facebook')) return 'facebook';
    if (candidate.includes('instagram')) return 'instagram';
    if (candidate.includes('whatsapp') || candidate === 'wa.me') return 'whatsapp';
    if (candidate.includes('google')) return 'google';
    if (candidate.includes('bing')) return 'bing';
    if (candidate.includes('youtube') || candidate === 'youtu.be') return 'youtube';
    if (candidate === 'x' || candidate.includes('twitter') || candidate.includes('t.co')) return 'x';
    return 'other';
  }
  if (!referrerHost) return 'direct';
  if (referrerHost.includes('facebook')) return 'facebook';
  if (referrerHost.includes('instagram')) return 'instagram';
  if (referrerHost.includes('whatsapp') || referrerHost === 'wa.me') return 'whatsapp';
  if (referrerHost.includes('google')) return 'google';
  if (referrerHost.includes('bing')) return 'bing';
  if (referrerHost.includes('youtube') || referrerHost === 'youtu.be') return 'youtube';
  if (referrerHost === 't.co' || referrerHost.includes('twitter') || referrerHost === 'x.com') return 'x';
  return 'other';
}

function getDeviceType(userAgent: string): 'mobile' | 'tablet' | 'desktop' {
  if (/iPad|Tablet|PlayBook|Silk/i.test(userAgent)) return 'tablet';
  if (/Android|iPhone|iPod|Mobile|IEMobile|Windows Phone/i.test(userAgent)) return 'mobile';
  return 'desktop';
}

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
  const referrer = typeof body.referrer === 'string' ? body.referrer.slice(0, 1000) : '';
  const utmSource = typeof body.utmSource === 'string' ? body.utmSource.slice(0, 100) : null;
  if (!EVENTS.has(eventType) || !pagePath.startsWith('/') || pagePath.length > 500
      || pagePath.startsWith('/admin') || pagePath.startsWith('/api/')
      || !UUID.test(sessionId) || (articleSlug !== null && articleSlug.length > 180)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  let referrerHost: string | null = null;
  if (referrer) {
    try {
      const parsed = new URL(referrer);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        if (host && host !== new URL(request.url).hostname.toLowerCase()) referrerHost = host.slice(0, 253);
      }
    } catch { /* Ignore malformed referrer values; never store the raw URL. */ }
  }
  const trafficSource = normalizeSource(utmSource, referrerHost);
  const countryHeader = (request.headers.get('cf-ipcountry') ?? '').toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(countryHeader) && !['XX','T1'].includes(countryHeader) ? countryHeader : null;
  const deviceType = getDeviceType(request.headers.get('user-agent') ?? '');

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from('editorial_analytics_events').insert({
      event_type: eventType, page_path: pagePath, session_id: sessionId,
      article_slug: articleSlug, platform: deviceType === 'desktop' ? 'desktop' : 'mobile',
      referrer_host: referrerHost, traffic_source: trafficSource,
      country_code: countryCode, device_type: deviceType,
    });
    if (error) return NextResponse.json({ ok: false }, { status: 503 });
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}

export async function GET(request: Request) {
  const auth = await requireEditorialApiEditor('analitik');
  if (auth.response) return auth.response;
  const requestedDays = Number(new URL(request.url).searchParams.get('days') ?? 30);
  const periodDays = DAYS.has(requestedDays) ? requestedDays : 30;
  const since = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await auth.editor.supabase.from('editorial_analytics_events')
    .select('event_type,page_path,article_slug,session_id,traffic_source,country_code,device_type,created_at')
    .gte('created_at', since).order('created_at', { ascending: false }).limit(20000);
  if (error) return NextResponse.json({ error: 'Data analitik tidak dapat dimuat.' }, { status: 503 });
  const events = data ?? [];
  const pages = new Map<string, number>();
  const articles = new Map<string, number>();
  const days = new Map<string, number>();
  const sources = new Map<string, number>();
  const countries = new Map<string, number>();
  const devices = new Map<string, number>();
  const visitors = new Set<string>();
  let articleViews = 0, shares = 0, pageViews = 0;
  for (const event of events) {
    if (event.event_type === 'share') shares++;
    if (event.event_type !== 'page_view' && event.event_type !== 'article_view') continue;
    pageViews++;
    visitors.add(event.session_id);
    pages.set(event.page_path, (pages.get(event.page_path) ?? 0) + 1);
    const day = String(event.created_at).slice(0,10);
    days.set(day, (days.get(day) ?? 0) + 1);
    const source = SOURCES.has(event.traffic_source) ? event.traffic_source : 'unknown';
    sources.set(source, (sources.get(source) ?? 0) + 1);
    if (event.country_code) countries.set(event.country_code, (countries.get(event.country_code) ?? 0) + 1);
    const device = event.device_type || 'unknown';
    devices.set(device, (devices.get(device) ?? 0) + 1);
    if (event.event_type === 'article_view') {
      articleViews++;
      if (event.article_slug) articles.set(event.article_slug, (articles.get(event.article_slug) ?? 0) + 1);
    }
  }
  const rank = (map: Map<string, number>, key: string) => [...map]
    .map(([label, count]) => ({ [key]: label, views: count }))
    .sort((a,b) => b.views-a.views);
  return NextResponse.json({
    periodDays, collected: events.length, pageViews, uniqueVisitors: visitors.size,
    articleViews, shares, truncated: events.length === 20000,
    topPages: rank(pages,'path').slice(0,10),
    topArticles: rank(articles,'slug').slice(0,10),
    sources: rank(sources,'source'),
    countries: rank(countries,'country').slice(0,15),
    devices: rank(devices,'device'),
    dailyViews: [...days].sort(([a],[b]) => a.localeCompare(b)).map(([date, views]) => ({ date, views })),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
