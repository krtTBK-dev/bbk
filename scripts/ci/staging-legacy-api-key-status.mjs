import { appendFile } from 'node:fs/promises';

const projectRef = 'xoilwpfffnhzemvftwxs';
const token = process.env.SUPABASE_ACCESS_TOKEN;

if (!token) {
  console.error('Staging API-key status check is missing its authorized token.');
  process.exit(2);
}

const endpoint = `https://api.supabase.com/v1/projects/${projectRef}/api-keys/legacy`;
let response;
try {
  response = await fetch(endpoint, {
    method: 'GET',
    headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
} catch {
  console.error('Staging legacy API-key status request failed before receiving a response.');
  process.exit(1);
}

if (!response.ok) {
  console.error(`Staging legacy API-key status request failed (HTTP ${response.status}); response body withheld.`);
  process.exit(1);
}

let status;
try {
  const metadata = await response.json();
  if (!metadata || typeof metadata.enabled !== 'boolean') throw new Error('invalid metadata');
  status = metadata.enabled;
} catch {
  console.error('Staging legacy API-key status response did not contain the expected boolean metadata; body withheld.');
  process.exit(1);
}

const outputFile = process.env.GITHUB_OUTPUT;
if (!outputFile) {
  console.error('GitHub Actions output channel is unavailable; status not reported.');
  process.exit(2);
}
await appendFile(outputFile, `legacy_enabled=${status}\n`);
console.log('Read-only legacy-key status metadata check completed; key values were neither logged nor persisted.');
