import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const workflow = await readFile('.github/workflows/bbk-production-deploy.yml', 'utf8');
assert.match(workflow, /refs\/heads\/arena\/645367b9-bbk/, 'deploy must stay on the approved branch');
assert.match(workflow, /BBK-PRODUCTION-DEPLOY/, 'deploy must require explicit owner confirmation');
assert.match(workflow, /BBK_PRODUCTION_CLOUDFLARE_API_TOKEN/, 'deploy must use the production-scoped Cloudflare token');
assert.match(workflow, /BBK_PRODUCTION_CLOUDFLARE_ACCOUNT_ID/, 'deploy must use the production account ID');
assert.match(workflow, /cloudflare\/wrangler\.production\.jsonc/, 'deploy must target the pinned public Worker config');
assert.doesNotMatch(workflow, /SUPABASE|supabase|migrations|test:editorial|import:public-snapshot/i, 'public release must not configure or run a database/editorial workflow');
assert.match(workflow, /\/admin \/login \/onboarding \/journalist/, 'smoke checks must keep editorial routes unavailable');

for (const path of ['app/api/editorial', 'app/api/internal', 'components/admin', 'lib/supabase', 'lib/editorial', 'supabase/candidates', 'supabase/staging']) {
  await assert.rejects(stat(path), { code: 'ENOENT' }, `${path} must not be part of the public-only feature tree`);
}

const admin = await readFile('app/admin/page.tsx', 'utf8');
const login = await readFile('app/login/page.tsx', 'utf8');
assert.match(admin, /notFound\(\)/, 'admin route must fail closed in this public-only release');
assert.match(login, /notFound\(\)/, 'login route must fail closed without an Auth backend');

const publicCodeRoots = ['app/(portal)', 'components', 'context', 'lib'];
async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(path));
    else if (/\.(?:[cm]?[jt]sx?)$/.test(entry.name)) files.push(path);
  }
  return files;
}
for (const root of publicCodeRoots) {
  for (const file of await walk(root)) {
    const source = await readFile(file, 'utf8');
    assert.doesNotMatch(source, /@supabase\/|@\/lib\/supabase|\/api\/editorial|\/api\/internal\/editorial/, `${file} must not connect public rendering to an editorial backend`);
  }
}

assert.match(await readFile('context/newsroom.tsx', 'utf8'), /publicFallbackArticles/, 'public pages must render the checked-in snapshot');
console.log('Public-only release contract: PASS — static snapshot only; no editorial API, Supabase runtime, SQL migration or editor route.');
