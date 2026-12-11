import { NextResponse } from 'next/server';
import { requireEditorialApiEditor } from '@/lib/supabase/editorial-api-auth';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const FONTS = new Set(['brand','anton','oswald','fjalla-one','archivo-black','bebas-neue','teko','saira-condensed','barlow-condensed','big-shoulders-display','poppins','montserrat','raleway','work-sans','dm-sans','playfair-display','libre-baskerville','merriweather','lora','cinzel','abril-fatface']);
function isRecord(value: unknown): value is Record<string, any> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function source(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return !/[\u0000-\u001f\\]/.test(value);
  try { const url = new URL(value); return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password; }
  catch { return false; }
}
function validConfig(value: unknown) {
  if (!isRecord(value) || !isRecord(value.logo) || !isRecord(value.banner) || !isRecord(value.masthead) || !isRecord(value.slogan)) return false;
  const n = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  const b = (v: unknown) => typeof v === 'boolean';
  const s = (v: unknown, max = 120) => typeof v === 'string' && v.length <= max;
  return source(value.logo.src) && s(value.logo.fileName) && n(value.logo.heightDesktop,24,180) && n(value.logo.heightMobile,20,120)
    && n(value.logo.gap,0,48) && b(value.logo.visible) && n(value.logo.plate,0,100)
    && source(value.banner.src) && s(value.banner.fileName) && b(value.banner.visible)
    && n(value.banner.focusX,0,100) && n(value.banner.focusY,0,100) && n(value.banner.widthDesktop,20,100)
    && n(value.banner.widthMobile,20,100) && n(value.banner.heightDesktop,0,500) && n(value.banner.heightMobile,0,400)
    && n(value.banner.opacity,0,100)
    && n(value.masthead.sizeDesktop,1,5) && n(value.masthead.sizeMobile,0.7,3)
    && [400,600,700,800,900].includes(value.masthead.weight) && n(value.masthead.letterSpacing,-0.1,0.2)
    && typeof value.masthead.color === 'string' && /^#[0-9a-f]{6}$/i.test(value.masthead.color)
    && ['left','center'].includes(value.masthead.align) && n(value.masthead.plate,0,100) && FONTS.has(value.masthead.fontFamily)
    && n(value.slogan.sizeDesktop,0.4,2) && n(value.slogan.sizeMobile,0.4,2)
    && typeof value.slogan.color === 'string' && /^#[0-9a-f]{6}$/i.test(value.slogan.color)
    && b(value.slogan.visible) && b(value.slogan.italic);
}

export async function GET() {
  const auth = await requireEditorialApiEditor('header dan identiti laman');
  if (auth.response) return auth.response;
  const { data, error } = await auth.editor.supabase.from('editorial_brand_settings')
    .select('draft_payload,published_payload,updated_at').eq('id','global').maybeSingle();
  if (error) return NextResponse.json({ error: 'Identiti laman tidak dapat dimuat.' }, { status: 503 });
  return NextResponse.json({ draft: data?.draft_payload ?? null, published: data?.published_payload ?? null,
    updatedAt: data?.updated_at ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: Request) {
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  const auth = await requireEditorialApiEditor('header dan identiti laman');
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'Data identiti tidak sah.' }, { status: 400 }); }
  if (!validConfig(body.config) || typeof body.publish !== 'boolean') {
    return NextResponse.json({ error: 'Konfigurasi logo, banner, masthead atau slogan tidak sah.' }, { status: 400 });
  }
  const { data: current } = await auth.editor.supabase.from('editorial_brand_settings')
    .select('published_payload').eq('id','global').maybeSingle();
  const { error } = await auth.editor.supabase.from('editorial_brand_settings').upsert({
    id: 'global', draft_payload: body.config,
    published_payload: body.publish ? body.config : (current?.published_payload ?? {}),
    updated_by: auth.editor.user.id, updated_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: 'Identiti gagal disimpan.' }, { status: 503 });
  return NextResponse.json({ code: body.publish ? 'PUBLISHED' : 'SAVED', draft: body.config,
    published: body.publish ? body.config : (current?.published_payload ?? {}) },
    { headers: { 'Cache-Control': 'no-store' } });
}
