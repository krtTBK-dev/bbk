import assert from 'node:assert/strict';
import { evaluateRestrictedStorageListing, findVerifiedStorageReference, storageListingContainsReference } from '../lib/editorial/staging-storage-list-assertion.mjs';

const reference = { id: 'test-object-id', name: 'known-reference.png' };
const expectedPath = 'editorial/preflight-random/known-reference.png';

assert.equal(findVerifiedStorageReference(null, expectedPath), null);
assert.equal(findVerifiedStorageReference([{ id: null, name: 'known-reference.png' }], expectedPath), null);
assert.equal(findVerifiedStorageReference([{ id: 'other-id', name: 'different.png' }], expectedPath), null);
assert.deepEqual(findVerifiedStorageReference([{ id: 'object-id', name: 'known-reference.png' }], expectedPath), { id: 'object-id', name: 'known-reference.png' });
assert.deepEqual(findVerifiedStorageReference([{ id: 'object-id', name: expectedPath }], expectedPath), { id: 'object-id', name: expectedPath });
assert.deepEqual(findVerifiedStorageReference([{ id: 'object-id', name: 'preflight-random/known-reference.png' }], expectedPath), { id: 'object-id', name: 'preflight-random/known-reference.png' });
assert.equal(storageListingContainsReference([{ name: 'known-reference.png' }], reference), true);
assert.equal(storageListingContainsReference([{ name: 'different.png' }], reference), false);

assert.equal(evaluateRestrictedStorageListing({ status: 200, body: [] }, reference).outcome, 'pass');
assert.equal(evaluateRestrictedStorageListing({ status: 403, body: { message: 'denied' } }, reference).outcome, 'pass');
assert.equal(evaluateRestrictedStorageListing({ status: 403, body: [reference] }, reference).outcome, 'fail');

const referenceLeak = evaluateRestrictedStorageListing({ status: 200, body: [reference] }, reference);
assert.equal(referenceLeak.outcome, 'fail');
assert.match(referenceLeak.reason, /reference object appeared/);
assert.equal(referenceLeak.reason.includes(reference.name), false);

const otherLeak = evaluateRestrictedStorageListing({ status: 200, body: [{ name: 'other-private.png' }] }, reference);
assert.equal(otherLeak.outcome, 'fail');
assert.match(otherLeak.reason, /returned object entries/);
assert.equal(otherLeak.reason.includes('other-private.png'), false);

assert.equal(evaluateRestrictedStorageListing({ status: 200, body: { error: 'unexpected shape' } }, reference).outcome, 'inconclusive');
assert.equal(evaluateRestrictedStorageListing({ status: 500, body: [] }, reference).outcome, 'inconclusive');
assert.equal(evaluateRestrictedStorageListing({ status: 200, body: [] }, null).outcome, 'inconclusive');

console.log('Staging Storage listing assertion tests passed.');
