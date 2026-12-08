const PROJECT_REF = 'xoilwpfffnhzemvftwxs';
const BUCKET = 'newsroom-media';
const PREFIX = 'editorial';
const ANON_KEY = process.env.BBK_STAGING_SUPABASE_ANON_KEY?.trim();

if (!ANON_KEY) {
  console.error('Staging Storage list audit could not run: the staging anon key is not configured.');
  process.exit(1);
}

const endpoint = `https://${PROJECT_REF}.supabase.co/storage/v1/object/list/${BUCKET}`;
let response;
try {
  response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefix: PREFIX, limit: 1, offset: 0 }),
    signal: AbortSignal.timeout(20_000),
  });
} catch {
  console.error('Staging Storage list audit request failed; credentials and response details were withheld.');
  process.exit(1);
}

const contentType = response.headers.get('content-type')?.split(';', 1)[0] ?? 'unknown';
let body = null;
try {
  const text = await response.text();
  body = text ? JSON.parse(text) : null;
} catch {
  // Report only the response shape; never print the body or object metadata.
}

let summary;
if (Array.isArray(body)) {
  summary = `HTTP ${response.status}; content type ${contentType}; JSON array with ${body.length} returned item(s), limit 1; object names withheld.`;
} else if (body === null) {
  summary = `HTTP ${response.status}; content type ${contentType}; response was not a JSON array; body withheld.`;
} else {
  summary = `HTTP ${response.status}; content type ${contentType}; JSON ${typeof body}; body withheld.`;
}
console.log(`Read-only Storage list audit: ${summary}`);
console.log(`::notice title=Read-only staging Storage list audit::${summary}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${summary}\n`);
}
