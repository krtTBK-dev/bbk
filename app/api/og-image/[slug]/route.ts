import { createSupabaseServerClient, supabaseConfigured } from '@/lib/supabase/server';

interface RouteContext {
  params: Promise<{ slug: string }>;
}

/**
 * Same-origin Open Graph image endpoint.
 * Social crawlers fetch this route on the BBK host; the route streams the
 * approved public article image from the newsroom-media Supabase bucket.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  if (!supabaseConfigured()) {
    return new Response('Not configured', { status: 503 });
  }

  const { slug } = await params;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('public_editorial_articles')
    .select('payload')
    .eq('slug', slug)
    .maybeSingle();

  if (error || !data?.payload) {
    return new Response('Not found', { status: 404 });
  }

  const payload = data.payload as { heroImage?: unknown };
  if (typeof payload.heroImage !== 'string') {
    return new Response('Image not found', { status: 404 });
  }

  let imageUrl: URL;
  let supabaseUrl: URL;
  try {
    imageUrl = new URL(payload.heroImage);
    supabaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '');
  } catch {
    return new Response('Invalid image URL', { status: 404 });
  }

  const allowedPrefix = '/storage/v1/object/public/newsroom-media/';
  if (
    imageUrl.protocol !== 'https:' ||
    imageUrl.origin !== supabaseUrl.origin ||
    !imageUrl.pathname.startsWith(allowedPrefix)
  ) {
    return new Response('Image source not allowed', { status: 404 });
  }

  try {
    const imageResponse = await fetch(imageUrl.toString(), { cache: 'force-cache' });
    if (!imageResponse.ok || !imageResponse.body) {
      return new Response('Image unavailable', { status: 502 });
    }

    const contentType = imageResponse.headers.get('content-type')?.split(';')[0] || 'application/octet-stream';
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(contentType)) {
      return new Response('Unsupported image type', { status: 415 });
    }

    const headers = new Headers({
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
      'Content-Disposition': 'inline; filename="bbk-article-preview"',
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': '*',
    });
    const contentLength = imageResponse.headers.get('content-length');
    if (contentLength) headers.set('Content-Length', contentLength);

    return new Response(imageResponse.body, { status: 200, headers });
  } catch {
    return new Response('Image fetch failed', { status: 502 });
  }
}
