import { createClient } from '@supabase/supabase-js';
import { revokeStagingTestAccountSessions } from './staging-auth-session-safety.mjs';
import { createActiveChiefSession } from './staging-active-chief-session.mjs';

const ref = 'xoilwpfffnhzemvftwxs';
const url = `https://${ref}.supabase.co`;
const approval = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';
const appUrl = (value) => {
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error('Staging app URL is invalid.'); }
  const approvedHost = env('BBK_STAGING_APP_HOST').toLowerCase();
  if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash
      || parsed.hostname.toLowerCase() !== approvedHost || parsed.hostname === 'bbk.krtbukitkepayang.workers.dev') {
    throw new Error('Staging app URL does not match the approved staging host.');
  }
  return parsed.origin;
};
const env = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing staging configuration: ${name}`);
  return value;
};
const email = (name) => {
  const value = env(name).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value === 'krtbukitkepayang@gmail.com') {
    throw new Error(`Invalid or production identity supplied for ${name}.`);
  }
  return value;
};
if (env('BBK_STAGING_SUPABASE_URL') !== url || env('BBK_STAGING_MUTATION_APPROVAL') !== approval) {
  throw new Error('Staging target or explicit mutation approval did not match.');
}
const app = appUrl(env('BBK_STAGING_APP_URL'));
const serviceKey = env('BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY');
const anonKey = env('BBK_STAGING_SUPABASE_ANON_KEY');
const outboxSecret = env('BBK_STAGING_EDITORIAL_OUTBOX_SECRET');
const bootstrapSecret = env('BBK_STAGING_INITIAL_CHIEF_BOOTSTRAP_SECRET');
const people = [
  { email: email('BBK_STAGING_ASSISTANT_TEST_EMAIL'), password: env('BBK_STAGING_ASSISTANT_TEST_PASSWORD'), role: 'assistant_chief_editor', name: 'BBK Staging Assistant Editor' },
  { email: email('BBK_STAGING_JOURNALIST_TEST_EMAIL'), password: env('BBK_STAGING_JOURNALIST_TEST_PASSWORD'), role: 'journalist', name: 'BBK Staging Journalist' },
];
if (new Set(people.map((p) => p.email)).size !== 2) throw new Error('Staging test identities must have distinct email addresses.');
if (people.some((p) => p.password.length < 8)) throw new Error('A staging test password does not meet the minimum length.');

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const anon = () => createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const check = (error, label) => { if (error) throw new Error(`${label} failed; inspect staging Auth/RBAC logs.`); };

async function users() {
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  check(error, 'Auth user lookup');
  return data.users;
}
async function userByEmail(value) {
  return (await users()).find((u) => u.email?.toLowerCase() === value) ?? null;
}
async function invitationFor(person) {
  const { data, error } = await admin.from('editorial_invitations')
    .select('id,email,target_role,status,expires_at')
    .eq('email', person.email).eq('target_role', person.role)
    .in('status', ['pending', 'accepted'])
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  check(error, `${person.role} invitation lookup`);
  if (data?.status === 'pending' && Date.parse(data.expires_at) <= Date.now()) return null;
  return data;
}
async function roleFor(userId) {
  const { data, error } = await admin.from('editorial_roles').select('user_id,role,status').eq('user_id', userId).maybeSingle();
  check(error, 'Editorial role lookup');
  return data;
}
async function outbox(invitationId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invitationId ?? '')) {
    throw new Error('Provisioning outbox requires one valid invitation ID.');
  }
  const url = `${app}/api/internal/editorial-outbox`;
  const headers = {
    authorization: `Bearer ${outboxSecret}`,
    'x-bbk-editorial-outbox-invitation-id': invitationId,
  };
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const response = await fetch(url, { method: 'POST', headers, signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (!response) throw new Error('Staging invitation outbox is unreachable.');
    if (!response.ok) throw new Error(`Staging invitation outbox returned HTTP ${response.status}.`);
    const result = await response.json();
    if (result.completed > 0 || result.failed > 0) return result;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('The targeted staging invitation did not complete before timeout.');
}
async function bootstrapChief(value) {
  const response = await fetch(`${app}/api/internal/editorial-bootstrap`, {
    method: 'POST', headers: { authorization: `Bearer ${bootstrapSecret}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email: value }), signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!response) throw new Error('Staging Chief bootstrap endpoint is unreachable.');
  if (response.status !== 202) throw new Error(`Staging Chief bootstrap returned HTTP ${response.status}.`);
}
async function signIn(person) {
  const client = anon();
  const { data, error } = await client.auth.signInWithPassword({ email: person.email, password: person.password });
  check(error, `${person.role} sign-in`);
  if (!data.user?.id || !data.user.email_confirmed_at || data.user.email?.toLowerCase() !== person.email) {
    throw new Error(`${person.role} Auth identity is not confirmed.`);
  }
  return { client, user: data.user };
}
async function recoverOrphanedChiefFixture(person) {
  if (person.role !== 'chief_editor' || person.email !== 'bbk_chief_test@gmail.com') {
    throw new Error('Refusing orphaned-role recovery for any identity outside the dedicated staging Chief test account.');
  }
  const response = await fetch(`${app}/api/internal/editorial-chief-fixture-recovery`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${bootstrapSecret}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ email: person.email }),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!response) throw new Error('Staging Chief fixture recovery endpoint is unreachable.');
  if (!response.ok) throw new Error(`Staging Chief fixture recovery returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result?.restored !== true) throw new Error('Staging Chief fixture recovery was not confirmed.');
}

async function ensurePerson(person, chiefClient = null) {
  let user = await userByEmail(person.email);
  let invitation = await invitationFor(person);
  let role = user ? await roleFor(user.id) : null;

  if (user && role) {
    if (role.role !== person.role || !['active', 'pending_approval'].includes(role.status)) {
      throw new Error(`Unexpected existing role/status for ${person.role}; refusing to overwrite it.`);
    }
    return { ...(await signIn(person)), invitation, role };
  }
  if (user && !role && person.role === 'chief_editor' && invitation?.status === 'accepted') {
    await recoverOrphanedChiefFixture(person);
    role = await roleFor(user.id);
    if (role?.role !== 'chief_editor' || role.status !== 'active') {
      throw new Error('Recovered staging Chief role did not pass database read-back verification.');
    }
    return { ...(await signIn(person)), invitation, role };
  }
  if (user && !invitation) throw new Error(`Existing ${person.role} Auth user has no matching invitation; operator review required.`);
  if (!invitation) {
    if (person.role === 'chief_editor') {
      await bootstrapChief(person.email);
    } else {
      const rpc = person.role === 'assistant_chief_editor' ? 'bbk_invite_assistant_chief' : 'bbk_invite_journalist';
      const { error } = await chiefClient.rpc(rpc, { p_email: person.email });
      check(error, `Create ${person.role} invitation`);
    }
    invitation = await invitationFor(person);
  }
  if (!invitation || invitation.status !== 'pending') throw new Error(`No pending invitation found for ${person.role}.`);

  if (!user) {
    await outbox(invitation.id);
    user = await userByEmail(person.email);
  }
  if (!user || user.user_metadata?.bbk_invitation_id !== invitation.id) {
    throw new Error(`Auth identity for ${person.role} was not created from its matching invitation. Check staging email delivery/outbox.`);
  }
  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
    email_confirm: true, password: person.password,
  });
  check(updateError, `Confirm and set password for ${person.role}`);
  const session = await signIn(person);
  const { data, error } = await session.client.rpc('bbk_complete_editorial_onboarding', {
    p_invitation_id: invitation.id, p_full_name: person.name, p_age: 34,
    p_gender: 'prefer_not_to_say', p_gender_detail: null, p_phone: '+60123456789',
  });
  check(error, `Complete ${person.role} onboarding`);
  if (data?.role !== person.role || (person.role !== 'journalist' && data?.status !== 'active')) {
    throw new Error(`Unexpected onboarding result for ${person.role}.`);
  }
  return { ...session, invitation, role: await roleFor(session.user.id) };
}

async function main() {
  let chiefSession;
  let cleanupError = false;
  try {
    console.log('Provisioning is locked to the dedicated BBK staging Supabase project.');
    chiefSession = await createActiveChiefSession({
      supabaseUrl: url, anonKey, serviceRoleKey: serviceKey, expectedProjectRef: ref,
    });
    console.log('PASS: the single active staging Chief Editor authenticated through a one-time CI session.');

    const assistant = await ensurePerson(people[0], chiefSession.client);
    if (assistant.role?.role !== 'assistant_chief_editor' || assistant.role.status !== 'active') {
      throw new Error('Staging Assistant Editor is not active.');
    }
    console.log('PASS: staging Assistant Editor identity and RBAC.');

    const journalist = await ensurePerson(people[1], chiefSession.client);
    if (journalist.role?.role !== 'journalist') throw new Error('Staging Journalist role is missing.');
    if (journalist.role.status === 'pending_approval') {
      const { error } = await chiefSession.client.rpc('bbk_approve_journalist', { p_user_id: journalist.user.id });
      check(error, 'Approve staging Journalist');
    }
    const finalJournalistRole = await roleFor(journalist.user.id);
    if (finalJournalistRole?.role !== 'journalist' || finalJournalistRole.status !== 'active') {
      throw new Error('Staging Journalist did not reach active status.');
    }
    console.log('PASS: staging Journalist identity, approval and RBAC.');

    for (const person of people) {
      const user = await userByEmail(person.email);
      const role = user ? await roleFor(user.id) : null;
      if (!user?.email_confirmed_at || role?.role !== person.role || role.status !== 'active') {
        throw new Error(`Final verification failed for ${person.role}.`);
      }
    }
    console.log('PASS: one active Chief plus confirmed Assistant and Journalist staging identities.');
  } finally {
    if (chiefSession?.client) {
      const { error } = await chiefSession.client.auth.signOut({ scope: 'local' });
      if (error) {
        console.error('SESSION CLEANUP FAILURE: temporary Chief CI session could not be revoked locally.');
        cleanupError = true;
      }
    }
    try {
      const revokedRoles = await revokeStagingTestAccountSessions({
        supabaseUrl: url, projectRef: ref, anonKey, accounts: people,
      });
      console.log(`PASS: staging test-account sessions revoked for ${revokedRoles.join(', ')}.`);
    } catch {
      console.error('SESSION CLEANUP FAILURE: staging Assistant/Journalist test sessions could not be revoked.');
      cleanupError = true;
    }
  }
  if (cleanupError) throw new Error('One or more staging acceptance sessions could not be revoked locally.');
}
main().catch((error) => {
  console.error(`Staging identity provisioning failed: ${error instanceof Error ? error.message : 'unexpected error'}`);
  process.exitCode = 1;
});
