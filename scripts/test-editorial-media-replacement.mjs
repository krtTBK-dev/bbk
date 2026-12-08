import assert from 'node:assert/strict';
import test from 'node:test';
import { replaceEditorialMedia } from '../lib/editorial/media-replacement.ts';

async function makeReplacement({ failRead = false, failStorage = false, failMetadata = false, throwMetadata = false, failRestore = false, failMetadataRestore = false } = {}) {
  const original = new Blob(['original image bytes'], { type: 'image/png' });
  const state = { object: original, metadata: { name: 'original', credit: 'old credit' } };
  const outcome = await replaceEditorialMedia({
    readOriginal: async () => failRead
      ? ({ data: null, error: { message: 'storage download failed' } })
      : ({ data: state.object, error: null }),
    replaceObject: async () => {
      state.object = new Blob(['replacement bytes'], { type: 'image/png' });
      return { data: null, error: failStorage ? { message: 'storage update failed after partial write' } : null };
    },
    persistMetadata: async () => {
      if (throwMetadata) throw new Error('database connection reset');
      if (failMetadata) return { data: null, error: { message: 'database unavailable' } };
      state.metadata = { name: 'replacement', credit: 'new credit' };
      return { data: { id: 'media_test' }, error: null };
    },
    restoreObject: async (blob) => {
      if (failRestore) return { data: null, error: { message: 'storage rollback failed' } };
      state.object = blob;
      return { data: null, error: null };
    },
    restoreMetadata: async () => {
      if (failMetadataRestore) return { data: null, error: { message: 'metadata rollback failed' } };
      state.metadata = { name: 'original', credit: 'old credit' };
      return { data: { id: 'media_test' }, error: null };
    },
  });
  return { outcome, state, original };
}

test('Storage reports a failed replacement after partial write: original bytes are restored', async () => {
  const { outcome, state, original } = await makeReplacement({ failStorage: true });
  assert.deepEqual(outcome, {
    ok: false, stage: 'storage_write', storageRestored: true, metadataRestored: true,
  });
  assert.equal(await state.object.text(), await original.text());
});

test('cannot read original object: replacement does not begin', async () => {
  const { outcome, state, original } = await makeReplacement({ failRead: true });
  assert.deepEqual(outcome, {
    ok: false, stage: 'original_read', storageRestored: null, metadataRestored: null,
  });
  assert.equal(await state.object.text(), await original.text());
  assert.deepEqual(state.metadata, { name: 'original', credit: 'old credit' });
});

test('metadata error after Storage replacement restores original bytes, MIME type and metadata', async () => {
  const { outcome, state, original } = await makeReplacement({ failMetadata: true });
  assert.deepEqual(outcome, {
    ok: false, stage: 'metadata_write', storageRestored: true, metadataRestored: true,
  });
  assert.equal(await state.object.text(), await original.text());
  assert.equal(state.object.type, 'image/png');
  assert.deepEqual(state.metadata, { name: 'original', credit: 'old credit' });
});

test('thrown metadata request also rolls back the Storage object and metadata', async () => {
  const { outcome, state, original } = await makeReplacement({ throwMetadata: true });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.stage, 'metadata_write');
  assert.equal(outcome.storageRestored, true);
  assert.equal(outcome.metadataRestored, true);
  assert.equal(await state.object.text(), await original.text());
});

test('reports metadata rollback failure while preserving a successfully restored original file', async () => {
  const { outcome, state, original } = await makeReplacement({ failMetadata: true, failMetadataRestore: true });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.storageRestored, true);
  assert.equal(outcome.metadataRestored, false);
  assert.equal(await state.object.text(), await original.text());
});

test('reports incomplete rollback instead of claiming the original file was restored', async () => {
  const { outcome, state } = await makeReplacement({ failMetadata: true, failRestore: true });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.storageRestored, false);
  assert.equal(outcome.metadataRestored, true);
  assert.equal(await state.object.text(), 'replacement bytes');
});

test('successful replacement persists metadata and keeps the replacement object', async () => {
  const { outcome, state } = await makeReplacement();
  assert.deepEqual(outcome, { ok: true, data: { id: 'media_test' } });
  assert.equal(await state.object.text(), 'replacement bytes');
  assert.deepEqual(state.metadata, { name: 'replacement', credit: 'new credit' });
});
