import assert from 'node:assert/strict';
import { decryptRecoverySnapshot, encryptRecoverySnapshot } from '../lib/editorial/staging-recovery-snapshot.mjs';

const key = 'bbk-staging-recovery-test-key-material-with-more-than-32-characters';
const snapshot = {
  projectRef: 'xoilwpfffnhzemvftwxs',
  runId: 'bbk-e2e-012345abcdef',
  userId: '11111111-2222-4333-8444-555555555555',
  siteContent: { settings: { editorName: 'PRIVATE-RECOVERY-CONTENT-CHECK' }, announcements: [] },
  userMetadata: { display_name: 'Staging Chief', email_verified: true },
  category: { id: 'category-1', name: 'News', slug: 'news', description: '', active: true, sortOrder: 1 },
};

const encrypted = encryptRecoverySnapshot(snapshot, key);
assert.equal(encrypted.includes('PRIVATE-RECOVERY-CONTENT-CHECK'), false, 'plaintext must not appear in the artifact envelope');
assert.deepEqual(decryptRecoverySnapshot(encrypted, key), snapshot, 'snapshot must round-trip exactly');

assert.throws(
  () => decryptRecoverySnapshot(encrypted, 'a-different-staging-recovery-key-material-that-is-long-enough'),
  /failed authentication/,
  'a different key must not decrypt the artifact',
);

const tampered = JSON.parse(encrypted);
tampered.ciphertext = Buffer.from('modified ciphertext').toString('base64');
assert.throws(
  () => decryptRecoverySnapshot(JSON.stringify(tampered), key),
  /failed authentication/,
  'modified ciphertext must fail authenticated decryption',
);

assert.throws(
  () => decryptRecoverySnapshot(JSON.stringify({ ...JSON.parse(encrypted), version: 99 }), key),
  /invalid envelope/,
  'unsupported snapshot envelope versions must be rejected',
);

console.log('PASS: staging recovery snapshot encryption, authenticated read-back, wrong-key rejection and tamper rejection.');
