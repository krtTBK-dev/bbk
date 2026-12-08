import assert from 'node:assert/strict';
import test from 'node:test';
import { runEditorialRpc } from '../lib/editorial/rpc.ts';
import { formatEditorialApiError } from '../lib/editorial/client-errors.ts';

for (const operation of ['save_editorial_change', 'delete_editorial_article']) {
  test(`${operation}: Supabase returned error maps to backend failure`, async () => {
    const outcome = await runEditorialRpc(async () => ({
      data: null,
      error: { message: 'database unavailable' },
    }));
    assert.deepEqual(outcome, { ok: false, status: 503 });
  });

  test(`${operation}: thrown RPC exception maps to backend failure`, async () => {
    const outcome = await runEditorialRpc(async () => {
      throw new Error('transport unavailable');
    });
    assert.deepEqual(outcome, { ok: false, status: 503 });
  });
}

test('a successful RPC preserves its returned data', async () => {
  const data = { ok: true, id: 'article_test' };
  assert.deepEqual(await runEditorialRpc(async () => ({ data, error: null })), { ok: true, data });
});

test('admin error messaging distinguishes invalid input from database failure and not-found', () => {
  assert.match(formatEditorialApiError(400, 'Tarikh tidak sah.', 'fallback'), /^Ralat input:/);
  assert.match(formatEditorialApiError(503, 'DB down.', 'fallback'), /^Kegagalan pangkalan data:/);
  assert.match(formatEditorialApiError(404, 'Not found.', 'fallback'), /^Rekod editorial tidak ditemui:/);
});
