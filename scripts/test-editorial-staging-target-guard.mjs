import assert from 'node:assert/strict';
import { assertEditorialAppRuntimeIdentity, assertSafeEditorialStagingTarget } from '../lib/editorial/staging-target-guard.mjs';

const staging = {
  appUrl: new URL('https://editor-staging.example.test'),
  supabaseUrl: new URL('https://stagingref123.supabase.co'),
  expectedProjectRef: 'stagingref123',
  stagingAppHost: 'editor-staging.example.test',
  productionAppHosts: ['bbk.krtbukitkepayang.workers.dev', 'news.custom-domain.example'],
  productionProjectRef: 'mplzoqudbzrevhehghbc',
  productionWorkerHost: 'bbk.krtbukitkepayang.workers.dev',
};
assert.equal(assertSafeEditorialStagingTarget(staging), 'stagingref123');
console.log('PASS: only the explicitly approved staging hostname and project are accepted.');

assert.throws(() => assertSafeEditorialStagingTarget({
  ...staging,
  appUrl: new URL('https://news.custom-domain.example'),
  stagingAppHost: 'news.custom-domain.example',
}), /production/);
console.log('PASS: a production custom domain is rejected even if also supplied as the purported staging host.');

assert.throws(() => assertSafeEditorialStagingTarget({
  ...staging,
  productionAppHosts: [],
}), /list of production hostnames/);
console.log('PASS: missing production-host denylist fails closed.');

assert.throws(() => assertSafeEditorialStagingTarget({
  ...staging,
  supabaseUrl: new URL('https://mplzoqudbzrevhehghbc.supabase.co'),
  expectedProjectRef: 'mplzoqudbzrevhehghbc',
}), /production/);
console.log('PASS: production Supabase project is rejected.');

const identity = {
  projectRef: 'stagingref123',
  canonicalHost: 'editor-staging.example.test',
  requestHost: 'editor-staging.example.test',
  deploymentEnvironment: 'staging',
};
assert.doesNotThrow(() => assertEditorialAppRuntimeIdentity(identity, {
  expectedProjectRef: 'stagingref123', appHost: 'editor-staging.example.test', productionProjectRef: 'mplzoqudbzrevhehghbc',
}));
assert.throws(() => assertEditorialAppRuntimeIdentity({ ...identity, workerTargetName: 'bbk' }, {
  expectedProjectRef: 'stagingref123', appHost: 'editor-staging.example.test', productionProjectRef: 'mplzoqudbzrevhehghbc',
  expectedWorkerName: 'bbk-editorial-staging',
}), /runtime does not attest/);
assert.throws(() => assertEditorialAppRuntimeIdentity({ ...identity, emailFrom: 'news@production.example' }, {
  expectedProjectRef: 'stagingref123', appHost: 'editor-staging.example.test', productionProjectRef: 'mplzoqudbzrevhehghbc',
  expectedEmailFrom: 'editorial@staging.example.test',
}), /runtime does not attest/);
assert.throws(() => assertEditorialAppRuntimeIdentity({ ...identity, deploymentEnvironment: 'production' }, {
  expectedProjectRef: 'stagingref123', appHost: 'editor-staging.example.test', productionProjectRef: 'mplzoqudbzrevhehghbc',
}));
assert.throws(() => assertEditorialAppRuntimeIdentity({ ...identity, projectRef: 'mplzoqudbzrevhehghbc', deploymentEnvironment: 'staging' }, {
  expectedProjectRef: 'stagingref123', appHost: 'editor-staging.example.test', productionProjectRef: 'mplzoqudbzrevhehghbc',
}));
console.log('PASS: app runtime must attest staging, the expected Supabase project, and matching canonical/request hosts.');
