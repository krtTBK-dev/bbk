import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from('editorial_calendar_events')
      .select('id,title,description,starts_at,ends_at,location,category,status')
      .eq('status','published').gte('starts_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
      .order('starts_at', { ascending: true }).limit(300);
    if (error) return NextResponse.json({ events: [] }, { headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json({ events: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ events: [] }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
