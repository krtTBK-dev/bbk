import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { isSameOriginMutation } from '@/lib/security/request-origin';
import { normaliseWhatsApp } from '@/lib/business-directory';

export const runtime = 'nodejs';

const TYPES = new Set(['physical','online','service','hybrid']);
const URL_FIELDS = ['website_url','facebook_url','instagram_url','tiktok_url'] as const;
const DISTRICTS = new Set(['Seremban','Port Dickson','Jempol','Jelebu','Kuala Pilah','Rembau','Tampin','Lain-lain']);

function clean(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function validOptionalUrl(value: string) {
  if (!value) return true;
  try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:'; }
  catch { return false; }
}
function slugify(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90) || 'perniagaan';
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  }
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > 12_000) {
    return NextResponse.json({ error: 'Borang terlalu besar.' }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    if (!request.body) throw new Error('Missing request body');
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > 12_000) {
        await reader.cancel().catch(() => undefined);
        return NextResponse.json({ error: 'Borang terlalu besar.' }, { status: 413 });
      }
      chunks.push(value);
    }
    const payload = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      payload.set(chunk, offset);
      offset += chunk.byteLength;
    }
    body = JSON.parse(new TextDecoder().decode(payload)) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Data borang tidak sah.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Data borang tidak sah.' }, { status: 400 });
  }
  if (body.consent !== true) return NextResponse.json({ error: 'Persetujuan penggunaan maklumat diperlukan.' }, { status: 400 });
  if (typeof body.website_trap === 'string' && body.website_trap.trim()) {
    return NextResponse.json({ error: 'Permohonan tidak dapat diterima.' }, { status: 400 });
  }

  const name = clean(body.name, 140);
  const description = clean(body.description, 2500);
  const categoryId = clean(body.category_id, 80);
  const businessType = clean(body.business_type, 20);
  const district = clean(body.district, 100);
  const locality = clean(body.locality, 120);
  const address = clean(body.address, 300);
  const contactName = clean(body.contact_name, 100);
  const contactPhone = normaliseWhatsApp(clean(body.contact_phone, 40));
  const contactEmail = clean(body.contact_email, 254).toLowerCase();
  const claimsLocalResident = body.claims_bukit_kepayang_resident === true;
  const whatsapp = normaliseWhatsApp(clean(body.whatsapp, 40));
  const urls = Object.fromEntries(URL_FIELDS.map((key) => [key, clean(body[key], 500)])) as Record<(typeof URL_FIELDS)[number], string>;

  if (name.length < 2 || description.length < 20 || !categoryId || !TYPES.has(businessType)
      || !DISTRICTS.has(district) || contactName.length < 2 || !/^\+[1-9][0-9]{7,14}$/.test(contactPhone)
      || !/^\+[1-9][0-9]{7,14}$/.test(whatsapp)
      || (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))
      || URL_FIELDS.some((key) => !validOptionalUrl(urls[key]))) {
    return NextResponse.json({ error: 'Sila semak nama, penerangan, kategori, lokasi, nombor WhatsApp dan pautan yang diberikan.' }, { status: 400 });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data: category, error: categoryError } = await admin.from('business_categories')
      .select('id').eq('id', categoryId).eq('active', true).maybeSingle();
    if (categoryError || !category) {
      return NextResponse.json({ error: 'Kategori perniagaan tidak sah atau tidak aktif.' }, { status: 400 });
    }

    const { count, error: throttleError } = await admin.from('businesses').select('id', { count: 'exact', head: true })
      .eq('contact_phone', contactPhone).gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
    if (throttleError) return NextResponse.json({ error: 'Semakan keselamatan permohonan tidak tersedia.' }, { status: 503 });
    if ((count ?? 0) >= 3) return NextResponse.json({ error: 'Had tiga permohonan bagi nombor ini dalam tempoh 24 jam telah dicapai.' }, { status: 429 });

    const slug = `${slugify(name)}-${randomBytes(3).toString('hex')}`;
    const { data, error } = await admin.from('businesses').insert({
      slug, name, description, category_id: categoryId, business_type: businessType,
      state: 'Negeri Sembilan', district, locality, address, whatsapp,
      ...urls, contact_name: contactName, contact_phone: contactPhone, contact_email: contactEmail,
      claims_bukit_kepayang_resident: claimsLocalResident, is_bukit_kepayang_resident: false,
      verification_status: 'pending', is_featured: false,
    }).select('id').single();

    if (error || !data?.id) {
      return NextResponse.json({ error: 'Permohonan tidak dapat disimpan buat masa ini.' }, { status: 503 });
    }
    return NextResponse.json({ code: 'SUBMITTED', message: 'Permohonan diterima untuk semakan BBK.' }, {
      status: 201, headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan direktori tidak tersedia buat masa ini.' }, { status: 503 });
  }
}
