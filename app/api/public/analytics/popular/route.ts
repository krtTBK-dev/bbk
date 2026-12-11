import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

/** Return aggregate article slugs and view counts only; never expose reader/session identifiers. */
export async function GET() {
  try {
    const supabase = createSupabaseAdminClient();
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase.from('editorial_analytics_events')
      .select('article_slug')
      .eq('event_type', 'article_view')
      .gte('created_at', since)
      .not('article_slug', 'is', null)
      .limit(20_000);
    if (error) return NextResponse.json({ topArticles: [] }, { headers: { 'Cache-Control': 'public, max-age=60' } });
    const counts = new Map<string, number>();
    for (const row of data ?? []) {
      if (typeof row.article_slug === 'string' && row.article_slug) {
        counts.set(row.article_slug, (counts.get(row.article_slug) ?? 0) + 1);
      }
    }
    const topArticles = [...counts].map(([slug, views]) => ({ slug, views }))
      .sort((a, b) => b.views - a.views).slice(0, 5);
    return NextResponse.json({ topArticles }, { headers: { 'Cache-Control': 'public, max-age=60' } });
  } catch {
    return NextResponse.json({ topArticles: [] }, { headers: { 'Cache-Control': 'public, max-age=60' } });
  }
}
