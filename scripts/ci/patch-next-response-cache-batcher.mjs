import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const runtimeDirectory = join(process.cwd(), 'node_modules/next/dist/compiled/next-server');
const runtimeFiles = readdirSync(runtimeDirectory)
  .filter((name) => name.endsWith('.js') && name.includes('.runtime.'));

assert.ok(runtimeFiles.length > 0, 'Next.js compiled server runtime files must exist');

const lookup = /\b(let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*this\.pending\.get\(\s*([A-Za-z_$][\w$]*)\s*\)\s*;\s*if\s*\(\s*\2\s*\)\s*return\s+\2\s*;/g;
const remaining = /\b(?:let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*this\.pending\.get\(\s*([A-Za-z_$][\w$]*)\s*\)\s*;\s*if\s*\(\s*\1\s*\)\s*return\s+\1\s*;/;
let patchedFiles = 0;
let patchedLookups = 0;

for (const name of runtimeFiles) {
  const path = join(runtimeDirectory, name);
  const original = readFileSync(path, 'utf8');
  let count = 0;
  const patched = original.replace(lookup, (match, declaration, variable, key) => {
    count += 1;
    return `${declaration} ${variable}=this.pending.get(${key});if(${variable}&&this.shareAcrossRequests)return ${variable};`;
  });

  if (count > 0) {
    writeFileSync(path, patched);
    patchedFiles += 1;
    patchedLookups += count;
  }
}

assert.ok(patchedFiles > 0, 'Expected Next.js ResponseCache Batcher lookup pattern was not found; stop release rather than ship an unpatched Worker');

for (const name of runtimeFiles) {
  const source = readFileSync(join(runtimeDirectory, name), 'utf8');
  assert.equal(remaining.test(source), false, `Unpatched cross-request Batcher lookup remains in ${name}`);
}

console.log(JSON.stringify({
  result: 'PASS',
  fix: 'disable sharing of in-flight ResponseCache renders across Worker requests',
  patchedFiles,
  patchedLookups,
  runtimeFiles: runtimeFiles.length,
}, null, 2));
