import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
assert.equal(config.name, 'bbk');
assert.equal(config.previews?.vars?.BBK_DEPLOYMENT_ENVIRONMENT, 'staging');
assert.equal(config.previews?.vars?.NEXT_PUBLIC_SUPABASE_URL, 'https://xoilwpfffnhzemvftwxs.supabase.co');
assert.match(config.previews?.vars?.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', /^sb_publishable_/);
assert.ok(config.previews.vars.NEXT_PUBLIC_SUPABASE_ANON_KEY.length > 20);

assert.equal(config.previews?.vars?.BBK_STAGING_APP_HOST, 'bbk-editorial-staging.krtbukitkepayang.workers.dev');
assert.deepEqual(config.previews?.services, [
  { binding: 'WORKER_SELF_REFERENCE', service: 'bbk-editorial-staging' },
]);
assert.ok(!JSON.stringify(config.previews).includes('mplzoqudbzrevhehghbc'));
assert.ok(!JSON.stringify(config.previews).includes('"service": "bbk"'));
console.log('PASS Cloudflare branch previews use only the staging Supabase project and the deployed staging Worker binding');
