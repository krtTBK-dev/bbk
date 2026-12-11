import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from('editorial_brand_settings')
      .select('published_payload').eq('id','global').maybeSingle();
    if (error || !data?.published_payload || Object.keys(data.published_payload).length === 0) {
      return NextResponse.json({ config: null }, { headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ config: data.published_payload }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ config: null }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
