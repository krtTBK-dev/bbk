import { createClient } from '@supabase/supabase-js';

const ref = 'xoilwpfffnhzemvftwxs';
const url = `https://${ref}.supabase.co`;
const app = 'https://bbk-editorial-staging.krtbukitkepayang.workers.dev';
const approval = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';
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
const serviceKey = env('BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY');
const anonKey = env('BBK_STAGING_SUPABASE_ANON_KEY');
const outboxSecret = env('BBK_STAGING_EDITORIAL_OUTBOX_SECRET');
const bootstrapSecret = env('BBK_STAGING_INITIAL_CHIEF_BOOTSTRAP_SECRET');
const people = [
  { email: email('BBK_STAGING_CHIEF_TEST_EMAIL'), password: env('BBK_STAGING_CHIEF_TEST_PASSWORD'), role: 'chief_editor', name: 'BBK Staging Chief Editor' },
  { email: email('BBK_STAGING_ASSISTANT_TEST_EMAIL'), password: env('BBK_STAGING_ASSISTANT_TEST_PASSWORD'), role: 'assistant_chief_editor', name: 'BBK Staging Assistant Editor' },
  { email: email('BBK_STAGING_JOURNALIST_TEST_EMAIL'), password: env('BBK_STAGING_JOURNALIST_TEST_PASSWORD'), role: 'journalist', name: 'BBK Staging Journalist' },
];
if (new Set(people.map((p) => p.email)).size !== 3) throw new Error('Staging test identities must have three distinct email addresses.');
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
async function outbox() {
  const response = await fetch(`${app}/api/internal/editorial-outbox`, {
    method: 'POST', headers: { authorization: `Bearer ${outboxSecret}`, 'content-type': 'application/json' },
    body: '{}', signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!response) throw new Error('Staging invitation outbox is unreachable.');
  if (!response.ok) throw new Error(`Staging invitation outbox returned HTTP ${response.status}.`);
  return response.json();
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

  // A prior staging acceptance can leave the dedicated Chief test identity with
  // an accepted invitation/profile/audit but without its RBAC row. Recover only
  // through the narrowly scoped, service_role-only database RPC. That RPC
  // verifies the fixed test identity, accepted invitation, profile, immutable
  // onboarding audit and single-Chief invariant; it refuses conflicting roles.
  if (user && invitation?.status === 'accepted' && person.role === 'chief_editor') {
    if (person.email !== 'bbk_chief_test@gmail.com') {
      throw new Error('Accepted Chief invitation is not the dedicated staging fixture; operator review required.');
    }
    const { data: restored, error: restoreError } = await admin.rpc(
      'bbk_restore_staging_orphaned_chief_fixture',
      { p_email: person.email },
    );
    if (restoreError?.code === '55000' &&
        /Another active Chief Editor prevents fixture recovery/.test(restoreError.message ?? '')) {
      throw new Error('The accepted Chief test invitation is orphaned, but a different active Chief Editor occupies the single Chief slot. Recovery was refused and no role was changed; operator review is required.');
    }
    check(restoreError, 'Guarded orphaned Chief fixture recovery');
    role = await roleFor(user.id);
    if (restored?.restored !== true || role?.role !== 'chief_editor' || role.status !== 'active') {
      throw new Error('Guarded Chief fixture recovery did not produce the expected active role.');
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
    await outbox();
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
  console.log('Provisioning is locked to the dedicated BBK staging Supabase project.');
  const chief = await ensurePerson(people[0]);
  if (chief.role?.role !== 'chief_editor' || chief.role.status !== 'active') throw new Error('Staging Chief Editor is not active.');
  console.log('PASS: staging Chief Editor identity and RBAC.');

  const assistant = await ensurePerson(people[1], chief.client);
  if (assistant.role?.role !== 'assistant_chief_editor' || assistant.role.status !== 'active') throw new Error('Staging Assistant Editor is not active.');
  console.log('PASS: staging Assistant Editor identity and RBAC.');

  const journalist = await ensurePerson(people[2], chief.client);
  if (journalist.role?.role !== 'journalist') throw new Error('Staging Journalist role is missing.');
  if (journalist.role.status === 'pending_approval') {
    const { error } = await chief.client.rpc('bbk_approve_journalist', { p_user_id: journalist.user.id });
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
  console.log('PASS: all three staging identities are confirmed with their expected active roles.');
}
main().catch((error) => {
  console.error(`Staging identity provisioning failed: ${error instanceof Error ? error.message : 'unexpected error'}`);
  process.exitCode = 1;
});
