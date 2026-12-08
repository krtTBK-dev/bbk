import assert from 'node:assert/strict';
import { getEditorialDestination, getEditorialRole } from '../lib/supabase/editor-access.ts';

const chief = {
  id: 'chief-user',
  email: 'krtbukitkepayang@gmail.com',
  email_confirmed_at: '2026-01-01T00:00:00Z',
  user_metadata: {},
};

function mockSupabase(row, error = null) {
  const calls = [];
  const query = {
    select(columns) { calls.push(['select', columns]); return this; },
    eq(column, value) { calls.push(['eq', column, value]); return this; },
    async maybeSingle() { return { data: row, error }; },
  };
  return { client: { from(table) { calls.push(['from', table]); return query; } }, calls };
}

{
  const { client, calls } = mockSupabase({ role: 'chief_editor' });
  assert.equal(await getEditorialDestination(client, chief, false), '/admin');
  assert.equal(await getEditorialRole(client, chief, false), 'chief_editor');
  assert.deepEqual(calls.filter(([name]) => name === 'select').map(([, columns]) => columns), ['role', 'role']);
}

{
  const { client, calls } = mockSupabase({ role: 'chief_editor' });
  const other = { ...chief, email: 'someone-else@example.com' };
  assert.equal(await getEditorialDestination(client, other, false), null);
  assert.equal(calls.length, 0, 'baseline-only mode must reject a non-Chief identity before querying the role');
}

{
  const { client } = mockSupabase({ role: 'journalist', status: 'active' });
  assert.equal(await getEditorialDestination(client, chief, false), null, 'baseline mode only accepts chief_editor');
}

{
  const { client, calls } = mockSupabase({ role: 'chief_editor', status: 'active' });
  assert.equal(await getEditorialDestination(client, chief, true), '/admin');
  assert.deepEqual(calls.filter(([name]) => name === 'select').map(([, columns]) => columns), ['role,status']);
}

{
  const journalist = { ...chief, email: 'reporter@example.com' };
  const { client } = mockSupabase({ role: 'journalist', status: 'pending_approval' });
  assert.equal(await getEditorialDestination(client, journalist, true), '/journalist');
}

{
  const invited = { ...chief, user_metadata: { bbk_invitation_id: 'opaque-id' } };
  const { client } = mockSupabase(null);
  assert.equal(await getEditorialDestination(client, invited, true), '/onboarding');
  assert.equal(await getEditorialDestination(client, invited, false), null);
}

console.log('Baseline access: PASS — role-only Chief lookup works without status; phase-two destinations remain schema-gated.');
