import assert from 'node:assert/strict';

const base = process.env.BBK_PRODUCTION_SITE_URL;
assert.equal(base, 'https://bbk.krtbukitkepayang.workers.dev', 'load smoke is pinned to the approved BBK production host');

const paths = [
  '/',
  '/arkib',
  '/galeri',
  '/polisi-editorial',
  '/aduan',
  '/api/public/site-identity',
  '/api/public/homepage-layout',
  '/api/public/calendar',
];
const concurrency = 10;
const rounds = 8;
const timeoutMs = 10_000;
const measurements = [];
const failures = [];
let completed = 0;

async function probe(path, sequence) {
  const started = performance.now();
  try {
    const response = await fetch(new URL(path, base), {
      method: 'GET',
      redirect: 'follow',
      headers: { accept: path.startsWith('/api/') ? 'application/json' : 'text/html' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const durationMs = performance.now() - started;
    const bytes = (await response.arrayBuffer()).byteLength;
    measurements.push({ path, status: response.status, durationMs, bytes });
    if (!response.ok) failures.push({ path, sequence, status: response.status });
  } catch (error) {
    failures.push({ path, sequence, error: error instanceof Error ? error.message : String(error) });
  }
  completed += 1;
}

for (let round = 0; round < rounds; round += 1) {
  const batch = Array.from({ length: concurrency }, (_, worker) => {
    const sequence = round * concurrency + worker;
    const path = paths[sequence % paths.length];
    return probe(path, sequence);
  });
  await Promise.all(batch);
}

const durations = measurements.map((item) => item.durationMs).sort((a, b) => a - b);
const percentile = (values, p) => values.length ? values[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)] : 0;
const p50 = percentile(durations, 0.5);
const p95 = percentile(durations, 0.95);
const max = durations.at(-1) ?? 0;
const summary = {
  host: base,
  method: 'GET only; anonymous; bounded concurrency smoke (not a saturation test)',
  concurrency,
  rounds,
  requests: completed,
  successful: measurements.length - failures.length,
  failures,
  latencyMs: { p50: Math.round(p50), p95: Math.round(p95), max: Math.round(max) },
  responseBytes: measurements.reduce((sum, item) => sum + item.bytes, 0),
};
console.log(JSON.stringify(summary, null, 2));
assert.equal(completed, concurrency * rounds, 'all bounded read probes completed');
assert.equal(failures.length, 0, 'all public routes respond successfully');
assert.ok(p95 <= 5_000, `p95 latency ${Math.round(p95)}ms must be at most 5000ms`);
assert.ok(max <= timeoutMs, `no probe may exceed ${timeoutMs}ms`);
console.log('PASS: production anonymous read routes passed the bounded 10-concurrent-user smoke check.');
