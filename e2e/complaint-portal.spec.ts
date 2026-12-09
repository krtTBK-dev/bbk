import { createHash, randomUUID } from 'node:crypto';
import { request as pwRequest, test, expect, type APIRequestContext } from '@playwright/test';
import { revokeStagingTestAccountSessions } from '../scripts/staging-auth-session-safety.mjs';

const appUrlText = process.env.BBK_COMPLAINT_E2E_APP_URL ?? '';
const supabaseUrlText = process.env.BBK_COMPLAINT_E2E_SUPABASE_URL ?? '';
const projectRef = process.env.BBK_COMPLAINT_E2E_PROJECT_REF ?? '';
const anonKey = process.env.BBK_COMPLAINT_E2E_ANON_KEY ?? '';
const serviceKey = process.env.BBK_COMPLAINT_E2E_SERVICE_ROLE_KEY ?? '';
const approval = process.env.BBK_COMPLAINT_E2E_MUTATION_APPROVAL ?? '';
const productionHosts = (process.env.BBK_COMPLAINT_E2E_PRODUCTION_HOSTS ?? '').split(',').map((value) => value.trim().toLowerCase());
const accounts = [
  { role: 'chief_editor', email: process.env.BBK_STAGING_CHIEF_TEST_EMAIL ?? '', password: process.env.BBK_STAGING_CHIEF_TEST_PASSWORD ?? '' },
  { role: 'assistant_chief_editor', email: process.env.BBK_STAGING_ASSISTANT_TEST_EMAIL ?? '', password: process.env.BBK_STAGING_ASSISTANT_TEST_PASSWORD ?? '' },
  { role: 'journalist', email: process.env.BBK_STAGING_JOURNALIST_TEST_EMAIL ?? '', password: process.env.BBK_STAGING_JOURNALIST_TEST_PASSWORD ?? '' },
];
const target = (() => { try { return { app: new URL(appUrlText), supabase: new URL(supabaseUrlText) }; } catch { return null; } })();
const validTarget = approval === 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET'
  && projectRef === 'xoilwpfffnhzemvftwxs' && target?.app.protocol === 'https:'
  && target?.supabase.toString().replace(/\/$/, '') === `https://${projectRef}.supabase.co`
  && !productionHosts.includes(target.app.hostname.toLowerCase())
  && accounts.every((account) => account.email && account.password)
  && new Set(accounts.map((account) => account.email.toLowerCase())).size === 3
  && accounts.every((account) => account.email.toLowerCase() !== 'krtbukitkepayang@gmail.com')
  && anonKey.length > 0 && serviceKey.length > 40;
const serviceHeaders = {
  apikey: serviceKey,
  ...(!serviceKey.startsWith('sb_secret_') ? { Authorization: `Bearer ${serviceKey}` } : {}),
};

function describeServiceKeyWithoutExposingIt(key: string) {
  const segments = key.split('.');
  if (segments.length !== 3) return `format=${key.startsWith('sb_secret_') ? 'sb_secret' : 'non-jwt'} jwtRole=not-applicable`;
  try {
    const payload = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8')) as { role?: unknown };
    return `format=jwt jwtRole=${typeof payload.role === 'string' ? payload.role : 'missing'}`;
  } catch {
    return 'format=jwt jwtRole=unreadable';
  }
}

async function cleanupSyntheticComplaints(api: APIRequestContext, marker?: string) {
  if (!target) throw new Error('Cannot clean synthetic complaints without a validated staging target.');
  const subjectFilter = marker
    ? `subject=eq.${encodeURIComponent(marker)}`
    : `subject=like.${encodeURIComponent('BBK browser complaint *')}`;
  const matches = await api.get(`${target.supabase.origin}/rest/v1/editorial_complaints?select=id,subject,contact&${subjectFilter}&contact=eq.${encodeURIComponent('browser-test@invalid.example')}`, { headers: serviceHeaders });
  if (!matches.ok()) throw new Error(`Could not find synthetic staging complaints for cleanup (HTTP ${matches.status()}).`);
  const rows = await matches.json() as Array<{ id: string; subject: string; contact: string }>;
  for (const row of rows) {
    if (!/^[0-9a-f-]{36}$/i.test(row.id) || !row.subject.startsWith('BBK browser complaint ') || row.contact !== 'browser-test@invalid.example') {
      throw new Error('Refusing to clean a staging complaint that does not match the synthetic test markers.');
    }
    const communications = await api.delete(`${target.supabase.origin}/rest/v1/editorial_complaint_communications?complaint_id=eq.${encodeURIComponent(row.id)}`, { headers: serviceHeaders });
    if (!communications.ok()) throw new Error(`Could not clean communications for synthetic complaint ${row.subject} (HTTP ${communications.status()}).`);
    const removed = await api.delete(`${target.supabase.origin}/rest/v1/editorial_complaints?id=eq.${encodeURIComponent(row.id)}&subject=eq.${encodeURIComponent(row.subject)}&contact=eq.${encodeURIComponent(row.contact)}`, {
      headers: { ...serviceHeaders, Prefer: 'return=representation' },
    });
    if (!removed.ok()) throw new Error(`Synthetic staging complaint cleanup failed for ${row.subject} (HTTP ${removed.status()}).`);
    const deletedRows = await removed.json() as Array<{ id: string }>;
    if (deletedRows.length !== 1 || deletedRows[0].id !== row.id) throw new Error(`Synthetic staging complaint cleanup did not remove exactly one row for ${row.subject}.`);
  }
}

test.describe.configure({ retries: 0 });
test.beforeAll(async () => {
  if (!validTarget || !target) return;
  const api = await pwRequest.newContext({ timeout: 10_000 });
  try {
    await cleanupSyntheticComplaints(api);
  } finally {
    await api.dispose();
  }
});

test.skip(!validTarget, 'Complaint E2E requires the exact approved staging Supabase project, three staging-only roles and mutation approval.');

test('public complaint persistence, private status, editor response history and role-based inbox access', async ({ browser }) => {
  test.setTimeout(90_000);
  if (!target) throw new Error('Staging target URL is invalid.');
  const marker = `BBK browser complaint ${randomUUID()}`;
  let referenceNumber = '';
  let accessCode = '';
  let complaintId = '';
  const accessCodeHash = (code: string) => createHash('sha256').update(code).digest('hex');
  const anonPage = await browser.newPage({ baseURL: target.app.origin });
  anonPage.on('response', (response) => {
    const pathname = new URL(response.url()).pathname;
    if (pathname !== '/api/editorial/complaints' || response.request().method() !== 'POST') return;
    let action = 'unknown';
    try { action = String(response.request().postDataJSON()?.action ?? 'unknown'); } catch { /* Ignore non-JSON request bodies. */ }
    console.log(`[anon ${action}] ${response.status()} ${response.request().method()} ${pathname} cache-control=${response.headers()['cache-control'] ?? 'missing'}`);
  });
  anonPage.on('pageerror', (error) => console.log(`[anon pageerror] ${error.message}`));
  // A standalone APIRequestContext is deliberately outside the traced browser context.
  const adminApi = await pwRequest.newContext({ timeout: 10_000 });
  const staffContext = async (account: typeof accounts[number]) => {
    const context = await browser.newContext({ baseURL: target!.app.origin });
    const page = await context.newPage();
    await page.goto('/login');
    await page.getByRole('textbox', { name: 'E-mel rasmi', exact: true }).fill(account.email);
    await page.getByLabel('Kata laluan', { exact: true }).fill(account.password);
    await page.getByRole('button', { name: 'Log Masuk', exact: true }).click();
    if (account.role === 'journalist') await expect(page).toHaveURL(/\/journalist(?:\?.*)?$/);
    else await expect(page).toHaveURL(/\/admin(?:\?.*)?$/);
    return { context, page };
  };

  try {
    await test.step('Submit a synthetic public complaint and capture its access details', async () => {
      await anonPage.goto('/aduan');
      await anonPage.getByRole('textbox', { name: 'Nama / inisial', exact: true }).fill('Penduduk ujian browser');
      await anonPage.getByRole('textbox', { name: 'E-mel / nombor hubungan', exact: true }).fill('browser-test@invalid.example');
      await anonPage.getByRole('textbox', { name: 'Isu ringkas', exact: true }).fill(marker);
      await anonPage.getByRole('textbox', { name: 'Butiran', exact: true }).fill(`Mesej sintetik untuk menguji portal staging. ${marker}`);
      await anonPage.getByRole('button', { name: 'Hantar aduan kepada editor', exact: true }).click();
      await expect(anonPage.getByRole('heading', { name: 'Aduan disimpan' })).toBeVisible();
      referenceNumber = (await anonPage.locator('.complaint-reference dd').nth(0).innerText()).trim();
      accessCode = (await anonPage.locator('.complaint-reference dd code').innerText()).trim();
      expect(referenceNumber).toMatch(/^BBK-[0-9]{4}-[0-9]{8}$/);
      expect(accessCode).toMatch(/^[A-Za-z0-9_-]{40,64}$/);
    });

    await test.step('Verify persisted complaint and public status privacy/access', async () => {
      const persisted = await adminApi.get(`${target.supabase.origin}/rest/v1/editorial_complaints?select=id,reference_number,access_code_hash,name,contact,subject,message,status&reference_number=eq.${encodeURIComponent(referenceNumber)}`, { headers: serviceHeaders });
      expect(persisted.ok()).toBeTruthy();
      const rows = await persisted.json();
      expect(rows).toHaveLength(1);
      complaintId = rows[0].id;
      expect(rows[0].access_code_hash).toBe(accessCodeHash(accessCode));
      expect(rows[0].subject).toBe(marker);

      await anonPage.getByRole('textbox', { name: 'Nombor rujukan', exact: true }).fill(referenceNumber);
      await anonPage.getByRole('textbox', { name: 'Kod akses', exact: true }).fill(accessCode);
      await anonPage.getByRole('button', { name: 'Semak status', exact: true }).click();
      await expect(anonPage.getByText('Status:', { exact: false })).toBeVisible();
      const publicLookup = await anonPage.evaluate(async ({ referenceNumber: ref, accessCode: code }) => {
        const response = await fetch('/api/editorial/complaints', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'lookup', referenceNumber: ref, accessCode: code }) });
        return { status: response.status, cacheControl: response.headers.get('cache-control'), body: await response.json() };
      }, { referenceNumber, accessCode });
      expect(publicLookup.status).toBe(200);
      expect(publicLookup.cacheControl).toMatch(/\bno-store\b/i);
      expect(publicLookup.cacheControl).not.toMatch(/\bpublic\b|s-maxage/i);
      expect(publicLookup.body.complaint).not.toHaveProperty('name');
      expect(publicLookup.body.complaint).not.toHaveProperty('contact');
      expect(publicLookup.body.complaint).not.toHaveProperty('message');
      const wrongCode = await anonPage.evaluate(async (ref) => {
        const response = await fetch('/api/editorial/complaints', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'lookup', referenceNumber: ref, accessCode: 'A'.repeat(43) }) });
        return response.status;
      }, referenceNumber);
      expect(wrongCode).toBe(404);
      expect(await anonPage.evaluate(async () => (await fetch('/api/editorial/complaints')).status)).toBe(403);
    });

    await test.step('Chief editor opens the complaint and posts a public reply', async () => {
      const chief = await staffContext(accounts[0]);
      chief.page.on('response', (response) => {
        const pathname = new URL(response.url()).pathname;
        if (pathname !== '/api/editorial/complaints' || response.request().method() !== 'POST') return;
        let action = 'unknown';
        try { action = String(response.request().postDataJSON()?.action ?? 'unknown'); } catch { /* Ignore non-JSON request bodies. */ }
        if (action === 'manage' || response.status() >= 400) console.log(`[chief ${action}] ${response.status()} ${response.request().method()} ${pathname}`);
        if (action === 'manage' && response.status() >= 500) {
          void response.text().then((body) => console.log(`[chief manage body] ${body.slice(0, 300)}`)).catch(() => console.log('[chief manage body] unavailable'));
        }
      });
      chief.page.on('pageerror', (error) => console.log(`[chief pageerror] ${error.message}`));
      await chief.page.getByRole('button', { name: 'Aduan & maklum balas', exact: true }).click();
      const complaintItem = chief.page.getByRole('button', { name: new RegExp(marker) });
      await expect(complaintItem).toBeVisible();
      await expect(chief.page.getByText(/[1-9]\d* baharu/)).toBeVisible();
      await complaintItem.click();
      await chief.page.getByRole('combobox', { name: 'Jenis rekod', exact: true }).selectOption('public_reply');
      await chief.page.getByRole('textbox', { name: 'Jawapan kepada pengadu', exact: true }).fill('Terima kasih. Aduan ini sedang disemak oleh editor.');
      await chief.page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('reviewing');
      const saveResponsePromise = chief.page.waitForResponse((response) => {
        if (new URL(response.url()).pathname !== '/api/editorial/complaints' || response.request().method() !== 'POST') return false;
        try { return response.request().postDataJSON()?.action === 'manage'; } catch { return false; }
      });
      await chief.page.getByRole('button', { name: 'Simpan tindakan', exact: true }).click();
      const saveResponse = await saveResponsePromise;
      if (!saveResponse.ok()) {
        const routeBody = await saveResponse.json().catch(() => ({})) as { error?: string };
        const rpcProbe = await adminApi.post(`${target.supabase.origin}/rest/v1/rpc/manage_editorial_complaint`, {
          headers: serviceHeaders,
          data: {
            p_complaint_id: complaintId,
            p_status: 'reviewing',
            p_event_type: 'diagnostic_noop',
            p_body: 'Synthetic non-mutating diagnostic probe.',
            p_actor_user_id: randomUUID(),
            p_actor_role: 'chief_editor',
          },
        });
        const rpcProbeBody = await rpcProbe.json().catch(() => ({})) as { code?: string; message?: string };
        const stateResponse = await adminApi.get(`${target.supabase.origin}/rest/v1/editorial_complaints?select=status&id=eq.${encodeURIComponent(complaintId)}`, { headers: serviceHeaders });
        const savedReplyResponse = await adminApi.get(`${target.supabase.origin}/rest/v1/editorial_complaint_communications?select=event_type,visibility&complaint_id=eq.${encodeURIComponent(complaintId)}&event_type=eq.public_reply`, { headers: serviceHeaders });
        const state = stateResponse.ok() ? await stateResponse.json() as Array<{ status: string }> : [];
        const replies = savedReplyResponse.ok() ? await savedReplyResponse.json() as Array<{ event_type: string; visibility: string }> : [];
        console.log(`[manage diagnostic] ${describeServiceKeyWithoutExposingIt(serviceKey)} routeHTTP=${saveResponse.status()} routeError=${routeBody.error ?? 'none'} rpcProbeHTTP=${rpcProbe.status()} rpcCode=${rpcProbeBody.code ?? 'none'} rpcMessage=${rpcProbeBody.message ?? 'none'} stateHTTP=${stateResponse.status()} persistedStatus=${state[0]?.status ?? 'unavailable'} replyHTTP=${savedReplyResponse.status()} publicReplyCount=${replies.length}`);
      }
      expect(saveResponse.ok(), `Editor save returned HTTP ${saveResponse.status()}.`).toBeTruthy();
      await expect(chief.page.getByText('Terima kasih. Aduan ini sedang disemak oleh editor.', { exact: true })).toBeVisible();
      const savedComplaint = await adminApi.get(`${target.supabase.origin}/rest/v1/editorial_complaints?select=status&id=eq.${encodeURIComponent(complaintId)}`, { headers: serviceHeaders });
      expect(savedComplaint.ok()).toBeTruthy();
      expect(await savedComplaint.json()).toEqual([{ status: 'reviewing' }]);
      const savedReply = await adminApi.get(`${target.supabase.origin}/rest/v1/editorial_complaint_communications?select=event_type,visibility,body&complaint_id=eq.${encodeURIComponent(complaintId)}&event_type=eq.public_reply`, { headers: serviceHeaders });
      expect(savedReply.ok()).toBeTruthy();
      expect(await savedReply.json()).toContainEqual({ event_type: 'public_reply', visibility: 'public', body: 'Terima kasih. Aduan ini sedang disemak oleh editor.' });
      await chief.context.close();
    });

    await test.step('Assistant chief editor adds an internal note', async () => {
      const assistant = await staffContext(accounts[1]);
      await assistant.page.getByRole('button', { name: 'Aduan & maklum balas', exact: true }).click();
      await assistant.page.getByRole('button', { name: new RegExp(marker) }).click();
      await assistant.page.getByRole('combobox', { name: 'Jenis rekod', exact: true }).selectOption('internal_note');
      const noteText = 'Nota ujian dalaman: susulan disahkan.';
      const savePromise = assistant.page.waitForResponse((response) => {
        if (new URL(response.url()).pathname !== '/api/editorial/complaints' || response.request().method() !== 'POST') return false;
        try {
          const body = response.request().postDataJSON();
          return body?.action === 'manage' && body?.eventType === 'internal_note';
        } catch {
          return false;
        }
      });
      await assistant.page.getByRole('textbox', { name: 'Nota dalaman', exact: true }).fill(noteText);
      await assistant.page.getByRole('button', { name: 'Simpan tindakan', exact: true }).click();
      const saveResponse = await savePromise;
      const saveBody = await saveResponse.json().catch(() => ({})) as { error?: unknown };
      const safeSaveError = typeof saveBody.error === 'string' ? saveBody.error.slice(0, 300) : 'no safe error message';
      expect(
        saveResponse.ok(),
        `Assistant internal note save returned HTTP ${saveResponse.status()}: ${safeSaveError}`,
      ).toBeTruthy();
      await expect(
        assistant.page.locator('.complaint-history article.internal').filter({ hasText: noteText }),
      ).toBeVisible();
      const savedNote = await adminApi.get(
        `${target.supabase.origin}/rest/v1/editorial_complaint_communications?select=event_type,visibility,body,actor_role&complaint_id=eq.${encodeURIComponent(complaintId)}&event_type=eq.internal_note&actor_role=eq.assistant_chief_editor`,
        { headers: serviceHeaders },
      );
      expect(savedNote.ok()).toBeTruthy();
      expect(await savedNote.json()).toContainEqual({
        event_type: 'internal_note',
        visibility: 'internal',
        body: noteText,
        actor_role: 'assistant_chief_editor',
      });
      await assistant.context.close();
    });

    await test.step('Anonymous reporter can see the public reply and status, but not the internal note', async () => {
      await anonPage.reload();
      await anonPage.getByRole('textbox', { name: 'Nombor rujukan', exact: true }).fill(referenceNumber);
      await anonPage.getByRole('textbox', { name: 'Kod akses', exact: true }).fill(accessCode);
      try {
        await expect(async () => {
          await anonPage.getByRole('button', { name: 'Semak status', exact: true }).click();
          await expect(anonPage.getByText('Terima kasih. Aduan ini sedang disemak oleh editor.')).toBeVisible({ timeout: 2_000 });
          await expect(anonPage.getByText(/Sedang disemak/)).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 15_000, intervals: [500, 1_000, 2_000] });
      } catch (error) {
        const snapshot = await anonPage.locator('.complaint-tracker').innerText().catch(() => '<complaint tracker unavailable>');
        console.log(`[complaint tracker at public-reply assertion]\n${snapshot.slice(0, 600)}`);
        throw error;
      }
      await expect(anonPage.getByText('Nota ujian dalaman: susulan disahkan.')).toHaveCount(0);
      await expect(anonPage.getByText(/Sedang disemak/)).toBeVisible();
    });

    const journalist = await staffContext(accounts[2]);
    const journalistAttempt = await journalist.page.evaluate(async () => (await fetch('/api/editorial/complaints')).status);
    expect(journalistAttempt).toBe(403);
    await expect(journalist.page.getByRole('button', { name: 'Aduan & maklum balas', exact: true })).toHaveCount(0);
    await journalist.context.close();

    const history = await adminApi.get(`${target.supabase.origin}/rest/v1/editorial_complaint_communications?select=event_type,visibility,actor_role,status_from,status_to&complaint_id=eq.${encodeURIComponent(complaintId)}&order=created_at.asc`, { headers: serviceHeaders });
    expect(history.ok()).toBeTruthy();
    const events = await history.json();
    expect(events.map((item: { event_type: string }) => item.event_type)).toEqual(['public_reply', 'internal_note']);
    expect(events.map((item: { actor_role: string }) => item.actor_role)).toEqual(['chief_editor', 'assistant_chief_editor']);
    expect(events.map((item: { visibility: string }) => item.visibility)).toEqual(['public', 'internal']);
    console.log(`PASS browser → staging API → Supabase complaint workflow; reference=${referenceNumber}; public access and staff privacy/RBAC verified`);
  } finally {
    await anonPage.close().catch(() => {});
    const teardownFailures: string[] = [];
    const cleanupApi = await pwRequest.newContext({ timeout: 10_000 });
    try {
      await cleanupSyntheticComplaints(cleanupApi, marker);
    } catch {
      teardownFailures.push('synthetic complaint cleanup');
    } finally {
      await cleanupApi.dispose().catch(() => {});
    }
    try {
      const revokedRoles = await revokeStagingTestAccountSessions({
        supabaseUrl: target!.supabase.origin,
        projectRef,
        anonKey,
        accounts,
      });
      console.log(`PASS: globally revoked and refresh-token-verified staging test sessions for ${revokedRoles.join(', ')}.`);
    } catch {
      teardownFailures.push('staging test-session revocation');
    }
    await adminApi.dispose().catch(() => {});
    if (teardownFailures.length > 0) {
      console.error(`Staging complaint teardown could not verify ${teardownFailures.join(' and ')}.`);
      throw new Error('Staging complaint cleanup/session revocation did not complete.');
    }
  }
});
