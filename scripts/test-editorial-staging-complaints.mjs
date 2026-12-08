import { randomUUID } from 'node:crypto';

const REQUIRED_APPROVAL = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';
const PROJECT_REF = 'xoilwpfffnhzemvftwxs';
const EDITOR = 'krtbukitkepayang@gmail.com';
function required(key) {
  const value = process.env[key]?.trim();
  if (!value) throw new Error(`Missing required staging setting: ${key}`);
  return value;
}
function safeJson(text) { try { return JSON.parse(text); } catch { return null; } }

const appUrl = new URL(required('BBK_STAGING_APP_URL'));
const expectedHost = required('BBK_STAGING_APP_HOST').toLowerCase();
const productionHosts = required('BBK_PRODUCTION_APP_HOSTS').split(',').map((host) => host.trim().toLowerCase()).filter(Boolean);
const supabaseUrl = required('BBK_STAGING_SUPABASE_URL');
const serviceRoleKey = required('BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY');
if (required('BBK_STAGING_MUTATION_APPROVAL') !== REQUIRED_APPROVAL) throw new Error('Explicit staging mutation approval is missing.');
if (appUrl.protocol !== 'https:' || appUrl.hostname.toLowerCase() !== expectedHost
    || productionHosts.includes(expectedHost) || supabaseUrl !== `https://${PROJECT_REF}.supabase.co`) {
  throw new Error('Refusing complaint acceptance test: app host or Supabase target is not the pinned non-production project.');
}
if (serviceRoleKey.length < 40) throw new Error('Staging service-role credential is invalid.');

const submissionKey = randomUUID();
const marker = `BBK staging complaint acceptance ${randomUUID()}`;
let acceptedResult;
try {
  const response = await fetch(new URL('/api/editorial/complaints', appUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: appUrl.origin,
      'sec-fetch-site': 'same-origin',
    },
    body: JSON.stringify({
      submissionKey,
      name: 'Automated BBK staging test',
      contact: 'bbk-staging-test@invalid.example',
      subject: '[UJIAN STAGING] Notifikasi aduan',
      message: `${marker}. Ini mesej sintetik; bukan aduan penduduk sebenar. Hantar notifikasi hanya kepada peti masuk rasmi editor.`,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  acceptedResult = safeJson(await response.text());
  if (!response.ok || acceptedResult?.accepted !== true || typeof acceptedResult.complaintId !== 'string') {
    throw new Error(`Staging complaint endpoint rejected the controlled test (HTTP ${response.status}).`);
  }
  if (acceptedResult.notificationStatus !== 'sent') {
    throw new Error(`Staging complaint was saved but Gmail notification was not confirmed (status: ${String(acceptedResult.notificationStatus)}).`);
  }

  const query = new URL('/rest/v1/editorial_complaints', supabaseUrl);
  query.searchParams.set('select', 'id,submission_key,subject,notification_status');
  query.searchParams.set('submission_key', `eq.${submissionKey}`);
  const read = await fetch(query, {
    headers: { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}` },
    signal: AbortSignal.timeout(20_000),
  });
  const rows = safeJson(await read.text());
  if (!read.ok || !Array.isArray(rows) || rows.length !== 1
      || rows[0].id !== acceptedResult.complaintId || rows[0].subject !== '[UJIAN STAGING] Notifikasi aduan'
      || rows[0].notification_status !== 'sent') {
    throw new Error('The synthetic staging complaint or confirmed notification status was not persisted in the pinned Supabase project.');
  }
  console.log(`PASS: staging complaint API saved one synthetic complaint and Gmail confirmed notification to ${EDITOR}; complaint_id=${acceptedResult.complaintId}; status=sent`);
} finally {
  // Keep staging tidy even when the provider or persistence assertion fails.
  const cleanupUrl = new URL('/rest/v1/editorial_complaints', supabaseUrl);
  cleanupUrl.searchParams.set('submission_key', `eq.${submissionKey}`);
  const cleanup = await fetch(cleanupUrl, {
    method: 'DELETE',
    headers: { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}`, Prefer: 'return=minimal' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!cleanup.ok) throw new Error('Staging complaint acceptance cleanup failed; remove only its unique synthetic record before rerunning.');
  console.log('PASS: synthetic staging complaint cleanup completed after the mail assertion');
}
