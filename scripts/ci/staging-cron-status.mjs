const token = process.env.BBK_STAGING_CLOUDFLARE_API_TOKEN;
const accountId = process.env.BBK_STAGING_CLOUDFLARE_ACCOUNT_ID;
const workerName = 'bbk-editorial-staging';
const apiOrigin = 'https://api.cloudflare.com/client/v4';

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!token || !accountId) fail('Staging Cloudflare read-only status check is missing required credentials.');

async function get(path, label) {
  let response;
  try {
    response = await fetch(`${apiOrigin}${path}`, {
      method: 'GET',
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    fail(`${label}: request failed before receiving a response; response body withheld.`);
  }

  let body;
  try { body = await response.json(); }
  catch { fail(`${label}: invalid JSON response (HTTP ${response.status}); body withheld.`); }
  if (!response.ok || body?.success !== true) {
    fail(`${label}: Cloudflare API returned HTTP ${response.status}; body withheld.`);
  }
  return { status: response.status, result: body.result };
}

const verification = await get('/user/tokens/verify', 'Cloudflare staging token verification');
if (verification.result?.status !== 'active') {
  fail(`Cloudflare staging token is not active (HTTP ${verification.status}); details withheld.`);
}
console.log(`Cloudflare token status: active (HTTP ${verification.status}).`);

const accountPath = `/accounts/${encodeURIComponent(accountId)}`;
const scripts = await get(`${accountPath}/workers/scripts`, 'Staging account Worker listing');
if (!Array.isArray(scripts.result)) fail('Staging account Worker listing had an unexpected shape; body withheld.');
const target = scripts.result.find((script) => script?.id === workerName || script?.name === workerName);
if (!target) fail(`Worker ${workerName} was not found in the GitHub editorial-staging Cloudflare account (HTTP ${scripts.status}).`);
console.log(`Worker identity: ${workerName} found in the configured editorial-staging account (HTTP ${scripts.status}).`);

const schedules = await get(`${accountPath}/workers/scripts/${encodeURIComponent(workerName)}/schedules`, 'Staging Worker Cron schedule read');
if (!Array.isArray(schedules.result?.schedules)
    || schedules.result.schedules.some((schedule) => typeof schedule?.cron !== 'string')) {
  fail(`Staging Worker Cron schedule response had an unexpected shape (HTTP ${schedules.status}); body withheld.`);
}
const expressions = schedules.result.schedules.map(({ cron }) => cron);
console.log(`Cron GET status: HTTP ${schedules.status}.`);
console.log(`Cron trigger count: ${expressions.length}.`);
for (const expression of expressions) console.log(`Cron expression: ${expression}`);
console.log('Read-only verification completed; no secret values or response bodies were logged or persisted.');
