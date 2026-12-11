import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { isSameOriginMutation } from '@/lib/security/request-origin';

const TYPES = {
  contact: 'Mesej kepada editor',
  correction: 'Permintaan pembetulan',
  business: 'Cadangan direktori perniagaan',
  complaint: 'Aduan kejiranan',
} as const;
type MessageType = keyof typeof TYPES;

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ error: 'Permintaan silang-origin ditolak.' }, { status: 403 });
  }
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > 10_000) return NextResponse.json({ error: 'Borang terlalu besar.' }, { status: 413 });

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Data borang tidak sah.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Data borang tidak sah.' }, { status: 400 });
  }
  // Honeypot field: normal readers never see or fill this input.
  if (typeof body.website === 'string' && body.website.trim()) {
    return NextResponse.json({ error: 'Borang tidak dapat diterima.' }, { status: 400 });
  }

  const type = (typeof body.type === 'string' ? body.type : '') as MessageType;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const contact = typeof body.contact === 'string' ? body.contact.trim() : '';
  const subjectInput = typeof body.subject === 'string' ? body.subject.trim() : '';
  const messageInput = typeof body.message === 'string' ? body.message.trim() : '';
  const articleSlug = typeof body.articleSlug === 'string' ? body.articleSlug.trim() : '';
  const validType = Object.hasOwn(TYPES, type);
  const validSubject = type === 'correction'
    ? Boolean(articleSlug)
    : Boolean(subjectInput) && subjectInput.length <= 130;
  if (!validType || !name || name.length > 100 || !contact || contact.length > 120
      || !validSubject || !messageInput || messageInput.length > 3000
      || (articleSlug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(articleSlug))) {
    return NextResponse.json({ error: 'Nama, cara dihubungi, perkara atau butiran mesej tidak sah.' }, { status: 400 });
  }

  const subject = type === 'correction'
    ? '[Permintaan pembetulan] Artikel'
    : `[${TYPES[type]}] ${subjectInput}`;
  const message = articleSlug ? `${messageInput}\n\nArtikel berkaitan: ${articleSlug}` : messageInput;
  if (message.length > 3000) {
    return NextResponse.json({ error: 'Butiran mesej melebihi had selepas pautan artikel ditambah.' }, { status: 400 });
  }
  const accessCode = randomBytes(16).toString('hex').toUpperCase();
  const accessCodeHash = createHash('sha256').update(accessCode).digest('hex');
  const submissionKey = randomUUID();
  const referenceNumber = `BBK-${new Date().toISOString().slice(0,10).replaceAll('-', '')}-${randomBytes(3).toString('hex').toUpperCase()}`;

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from('editorial_complaints').insert({
      submission_key: submissionKey,
      reference_number: referenceNumber,
      access_code_hash: accessCodeHash,
      name,
      contact,
      subject,
      message,
    }).select('reference_number').single();
    if (error || !data?.reference_number) {
      return NextResponse.json({ error: 'Peti mesej newsroom tidak dapat menerima kiriman buat masa ini.' }, { status: 503 });
    }
    return NextResponse.json({
      code: 'SAVED',
      referenceNumber: data.reference_number,
      accessCode,
    }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Perkhidmatan newsroom tidak tersedia buat masa ini.' }, { status: 503 });
  }
}
