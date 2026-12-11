import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from('editorial_homepage_layout')
      .select('published_payload,updated_at').eq('id','global').maybeSingle();
    if (error) return NextResponse.json({ layout: { sections: [] } }, { headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json({ layout: data?.published_payload ?? { sections: [] } },
      { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ layout: { sections: [] } }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
