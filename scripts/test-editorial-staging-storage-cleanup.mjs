import assert from 'node:assert/strict';
import { cleanupStoragePrefix } from '../lib/editorial/staging-storage-cleanup.mjs';

const prefix = 'editorial/preflight-run';
const candidate = `${prefix}/chief.png`;
const entry = { name: 'chief.png' };
const assistantToken = 'assistant-session-test-token';

function runCleanup(options) {
  return cleanupStoragePrefix({
    ...options,
    token: assistantToken,
    list: async (requestedPrefix, token) => {
      assert.equal(requestedPrefix, prefix);
      assert.equal(token, assistantToken);
      return options.list(requestedPrefix);
    },
    remove: async (path, token) => {
      assert.equal(token, assistantToken);
      return options.remove(path);
    },
  });
}

// Already absent: don't DELETE a path that was never uploaded or was already deleted by Assistant.
let deleteCalls = 0;
const absentResult = await runCleanup({
  prefix,
  candidates: [candidate],
  list: async () => ({ ok: true, status: 200, body: [] }),
  remove: async () => { deleteCalls += 1; return { ok: true, status: 200 }; },
});
assert.deepEqual(absentResult, { ok: true, status: 200 });
assert.equal(deleteCalls, 0);

// A rejected upload leaves no object; the Assistant session listing confirms absence without a false failure.
const rejectedUpload = { ok: false, status: 415 };
assert.equal(rejectedUpload.ok, false);
const rejectedUploadCleanup = await runCleanup({
  prefix,
  candidates: [candidate],
  list: async () => ({ ok: true, status: 200, body: [] }),
  remove: async () => { deleteCalls += 1; return { ok: true, status: 200 }; },
});
assert.equal(rejectedUploadCleanup.ok, true);
assert.equal(deleteCalls, 0);

// DELETE succeeds and the subsequent Assistant-session listing confirms the object is gone.
let objectExists = true;
deleteCalls = 0;
const deletedResult = await runCleanup({
  prefix,
  candidates: [candidate],
  list: async () => ({ ok: true, status: 200, body: objectExists ? [entry] : [] }),
  remove: async (path) => {
    assert.equal(path, candidate);
    deleteCalls += 1;
    objectExists = false;
    return { ok: true, status: 200 };
  },
});
assert.deepEqual(deletedResult, { ok: true, status: 200 });
assert.equal(deleteCalls, 1);

// Retry DELETE when verification still sees the object; return only final HTTP status, never its name.
deleteCalls = 0;
const persistentResult = await runCleanup({
  prefix,
  candidates: [candidate],
  list: async () => ({ ok: true, status: 200, body: [entry] }),
  remove: async () => { deleteCalls += 1; return { ok: true, status: 200 }; },
});
assert.deepEqual(persistentResult, { ok: false, status: 200, reason: 'objects_remain' });
assert.equal(deleteCalls, 2);
assert.equal(JSON.stringify(persistentResult).includes(candidate), false);

// A failed final Assistant-session listing returns its HTTP status only.
const unverifiableResult = await runCleanup({
  prefix,
  candidates: [candidate],
  list: async () => ({ ok: false, status: 503, body: { detail: 'withheld' } }),
  remove: async () => ({ ok: true, status: 200 }),
});
assert.deepEqual(unverifiableResult, { ok: false, status: 503, reason: 'verification_failed' });

console.log('Staging Storage cleanup tests passed.');
