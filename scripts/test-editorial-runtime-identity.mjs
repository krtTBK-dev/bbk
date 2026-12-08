import assert from 'node:assert/strict';
import { createEditorialRuntimeIdentity } from '../lib/editorial/runtime-identity.ts';

const staging = createEditorialRuntimeIdentity({
  supabaseUrl: 'https://stagingref123.supabase.co',
  siteUrl: 'https://editor-staging.example.test',
  requestUrl: 'https://editor-staging.example.test/api/editorial/identity',
  deploymentEnvironment: 'staging',
  workerTargetName: 'bbk-editorial-staging',
  emailProvider: 'apps_script_gmail',
  emailFrom: 'krtbukitkepayang@gmail.com',
});
assert.deepEqual(staging, {
  projectRef: 'stagingref123',
  canonicalHost: 'editor-staging.example.test',
  requestHost: 'editor-staging.example.test',
  deploymentEnvironment: 'staging',
  workerTargetName: 'bbk-editorial-staging',
  emailProvider: 'apps_script_gmail',
  emailFrom: 'krtbukitkepayang@gmail.com',
});
console.log('PASS: runtime identity derives staging project, app host, Worker target and sender configuration.');

const customProductionDomain = createEditorialRuntimeIdentity({
  supabaseUrl: 'https://prodref123.supabase.co',
  siteUrl: 'https://news.custom-domain.example',
  requestUrl: 'https://news.custom-domain.example/api/editorial/identity',
  deploymentEnvironment: 'production',
});
assert.equal(customProductionDomain.deploymentEnvironment, 'production');
assert.equal(customProductionDomain.canonicalHost, 'news.custom-domain.example');
console.log('PASS: a production deployment on a custom host retains a production environment identity.');

const wrongHost = createEditorialRuntimeIdentity({
  supabaseUrl: 'https://stagingref123.supabase.co',
  siteUrl: 'https://editor-staging.example.test',
  requestUrl: 'https://unexpected.example.test/api/editorial/identity',
  deploymentEnvironment: 'staging',
});
assert.notEqual(wrongHost.canonicalHost, wrongHost.requestHost);
console.log('PASS: noncanonical request host is distinguishable and can be rejected by the runner.');

const unknownEnvironment = createEditorialRuntimeIdentity({
  supabaseUrl: 'http://127.0.0.1:54321',
  siteUrl: undefined,
  requestUrl: 'http://localhost:3100/api/editorial/identity',
  deploymentEnvironment: undefined,
});
assert.equal(unknownEnvironment.projectRef, null);
assert.equal(unknownEnvironment.canonicalHost, null);
assert.equal(unknownEnvironment.deploymentEnvironment, 'unknown');
console.log('PASS: missing/unrecognized runtime configuration fails closed.');
