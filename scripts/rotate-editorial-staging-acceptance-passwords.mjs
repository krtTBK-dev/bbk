import { createClient } from '@supabase/supabase-js';

const projectRef = 'xoilwpfffnhzemvftwxs';
const projectUrl = `https://${projectRef}.supabase.co`;
const approvalPhrase = 'I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing staging configuration: ${name}`);
  return value;
}

const configuredUrl = required('BBK_STAGING_SUPABASE_URL');
const approval = required('BBK_STAGING_MUTATION_APPROVAL');
const secretKey = required('BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY');
const publishableKey = required('BBK_STAGING_SUPABASE_ANON_KEY');

if (configuredUrl !== projectUrl || approval !== approvalPhrase) {
  throw new Error('Password rotation refused: staging project or explicit mutation approval did not match.');
}
if (!secretKey.startsWith('sb_secret_')) {
  throw new Error('Password rotation refused: a newly created sb_secret_ API key is required.');
}

function email(name) {
  const value = required(name).toLowerCase();
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value) || value === 'krtbukitkepayang@gmail.com') {
    throw new Error(`Invalid or production identity supplied for ${name}.`);
  }
  return value;
}

const people = [
  { email: email('BBK_STAGING_CHIEF_TEST_EMAIL'), password: required('BBK_STAGING_CHIEF_TEST_PASSWORD'), role: 'chief_editor' },
  { email: email('BBK_STAGING_ASSISTANT_TEST_EMAIL'), password: required('BBK_STAGING_ASSISTANT_TEST_PASSWORD'), role: 'assistant_chief_editor' },
  { email: email('BBK_STAGING_JOURNALIST_TEST_EMAIL'), password: required('BBK_STAGING_JOURNALIST_TEST_PASSWORD'), role: 'journalist' },
];

if (new Set(people.map((person) => person.email)).size !== 3) {
  throw new Error('Password rotation refused: staging identities must have three distinct email addresses.');
}
if (new Set(people.map((person) => person.password)).size !== 3
  || people.some((person) => person.password.length < 32)) {
  throw new Error('Password rotation refused: all three passwords must be unique random values of at least 32 characters.');
}

const admin = createClient(projectUrl, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

function check(error, label) {
  if (error) throw new Error(`${label} failed; inspect staging Auth/RBAC logs.`);
}

async function main() {
  const { data: listed, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  check(listError, 'Staging Auth account lookup');

  // Preflight all three identities and their existing active RBAC assignments
  // before changing any password.
  const targets = [];
  for (const person of people) {
    const user = listed.users.find((candidate) => candidate.email?.toLowerCase() === person.email);
    if (!user?.id || !user.email_confirmed_at) {
      throw new Error(`Password rotation refused: confirmed staging account for ${person.role} was not found.`);
    }
    const { data: role, error: roleError } = await admin
      .from('editorial_roles')
      .select('user_id,role,status')
      .eq('user_id', user.id)
      .maybeSingle();
    check(roleError, `Staging RBAC preflight for ${person.role}`);
    if (role?.user_id !== user.id || role.role !== person.role || role.status !== 'active') {
      throw new Error(`Password rotation refused: ${person.role} did not match its expected active staging RBAC role.`);
    }
    targets.push({ person, user });
  }

  for (const { person, user } of targets) {
    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      password: person.password,
    });
    check(updateError, `Auth Admin password rotation for ${person.role}`);

    const verifier = createClient(projectUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: signedIn, error: signInError } = await verifier.auth.signInWithPassword({
      email: person.email,
      password: person.password,
    });
    check(signInError, `New password verification for ${person.role}`);
    if (signedIn.user?.id !== user.id) {
      throw new Error(`New password verification returned an unexpected Auth identity for ${person.role}.`);
    }
    await verifier.auth.signOut({ scope: 'local' });
    console.log(`PASS: ${person.role} staging Auth password rotated and verified.`);
  }

  console.log('PASS: all three staging test-account passwords were rotated before application build/deploy.');
}

main().catch((error) => {
  console.error(`Staging password rotation failed: ${error instanceof Error ? error.message : 'unexpected error'}`);
  process.exitCode = 1;
});
