import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(repo, 'node_modules', '.bin', process.platform === 'win32' ? 'supabase.cmd' : 'supabase');
const productionRef = 'mplzoqudbzrevhehghbc';
const officialEmail = 'krtbukitkepayang@gmail.com';
const readerEmail = 'bbk-reader@local.test';
const projectRef = `bbk-e2e-${randomBytes(4).toString('hex')}`;
const workdir = path.join(repo, `.local-bbk-e2e-${projectRef.slice(-8)}`);
const appUrl = 'http://127.0.0.1:3100';
const supabaseUrl = 'http://127.0.0.1:54321';
let localStarted = false;
let failure = 0;

function isProductionUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.hostname.includes(productionRef);
  } catch {
    return value.includes(productionRef);
  }
}

for (const name of ['SUPABASE_URL', 'SUPABASE_DB_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'BBK_E2E_SUPABASE_URL', 'DATABASE_URL', 'DB_URL']) {
  if (isProductionUrl(process.env[name])) {
    throw new Error(`Refusing to start local E2E: ${name} points at the production project.`);
  }
}

function sanitizedEnvironment(extra = {}) {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name.startsWith('SUPABASE_') || name.startsWith('NEXT_PUBLIC_SUPABASE_') || name.startsWith('BBK_E2E_')) delete env[name];
  }
  for (const name of [
    'SERVICE_ROLE_KEY', 'ANON_KEY', 'JWT_SECRET', 'DATABASE_URL', 'DB_URL', 'POSTGRES_URL',
    'POSTGRES_PASSWORD', 'DOCKER_HOST', 'DOCKER_CONTEXT',
    'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ]) delete env[name];
  return { ...env, ...extra };
}

function run(command, args, { cwd = repo, env = sanitizedEnvironment(), capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return result;
}

function runCli(args, options = {}) {
  const result = run(cli, [...args, '--workdir', workdir], { capture: true, ...options });
  if (result.status !== 0) {
    const command = args[0] ?? 'command';
    const safeDetails = `${result.stderr ?? ''}\n${result.stdout ?? ''}`
      .split('\n')
      .filter((line) => !/(ANON_KEY|SERVICE_ROLE_KEY|JWT_SECRET|DB_URL|DATABASE_URL|PASSWORD|TOKEN)=/i.test(line))
      .slice(-12)
      .join('\n');
    console.error(`Supabase local ${command} failed (exit ${result.status ?? 'unknown'}).`);
    if (safeDetails.trim()) console.error(safeDetails);
    throw new Error(`Supabase local ${command} did not complete.`);
  }
  return result.stdout ?? '';
}

function updateGeneratedConfig() {
  const configPath = path.join(workdir, 'supabase', 'config.jsonc');
  let config = readFileSync(configPath, 'utf8');
  config = config.replace(/("project_id"\s*:\s*)"[^"]*"/, `$1"${projectRef}"`);
  config = config.replace(/("site_url"\s*:\s*)"[^"]*"/, `$1"${appUrl}"`);
  config = config.replace(/("enable_signup"\s*:\s*)true/, '$1false');
  if (!config.includes(`"project_id": "${projectRef}"`) || !config.includes('"enable_signup": false')) {
    throw new Error('Generated local Supabase config failed project/signup assertions.');
  }
  writeFileSync(configPath, config);
  writeFileSync(path.join(workdir, 'supabase', 'seed.sql'), '-- Intentionally empty: test account is provisioned per run by the local-only runner.\n');
}

const auditedBody = `
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
`;
const auditedMd5 = createHash('md5').update(auditedBody).digest('hex');
assert.equal(auditedMd5, 'c44fb229ea8a6b0afd04a0a33261c16c', 'local trigger fixture must match the audited function body');

function writeMigration(version, name, sql) {
  const dir = path.join(workdir, 'supabase', 'migrations');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${version}_${name}.sql`), sql);
}

function prepareMigrations() {
  writeMigration('20261205000100', 'local_audited_rls_trigger_fixture', `
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$${auditedBody}$function$;
ALTER FUNCTION public.rls_auto_enable() OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC, anon, authenticated, service_role;
CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  EXECUTE FUNCTION public.rls_auto_enable();
`);
  const remediation = readFileSync(path.join(repo, 'supabase/candidates/rls_auto_enable_fail_closed.sql'), 'utf8');
  const baseline = readFileSync(path.join(repo, 'supabase/candidates/0004_editorial_baseline_hardened.sql'), 'utf8');
  writeMigration('20261205000200', 'reviewed_fail_closed_rls_candidate', remediation);
  writeMigration('20261205000300', 'reviewed_editorial_baseline_candidate', baseline);
}

function statusVariables() {
  const raw = runCli(['status', '--output-format', 'json']);
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw new Error('Could not parse Supabase local status; refusing to use unverified endpoint keys.'); }
  const values = Array.isArray(parsed) ? Object.assign({}, ...parsed) : parsed;
  const get = (name) => values?.[name] ?? values?.[name.toLowerCase()] ?? '';
  const url = get('API_URL') || get('SUPABASE_URL');
  const anonKey = get('ANON_KEY');
  const serviceRoleKey = get('SERVICE_ROLE_KEY');
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsedUrl.hostname)
    || parsedUrl.port !== '54321' || !anonKey || !serviceRoleKey
    || url.includes(productionRef)) {
    throw new Error('Supabase CLI did not report verified loopback-only local endpoints.');
  }
  return { url, anonKey, serviceRoleKey };
}

async function createLocalAuthUser({ url, serviceRoleKey }, email, label) {
  const password = randomBytes(32).toString('base64url');
  const response = await fetch(`${url}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!response.ok) throw new Error(`Could not create the isolated local ${label} identity (HTTP ${response.status}).`);
  const created = await response.json();
  const user = created.user ?? created;
  if (!/^[0-9a-f-]{36}$/i.test(user.id ?? '') || user.email?.toLowerCase() !== email) {
    throw new Error(`Supabase Auth returned an unexpected local ${label} identity.`);
  }
  return { user, password };
}

async function createLocalEditor(local) {
  const { user, password } = await createLocalAuthUser(local, officialEmail, 'editor');
  const sqlFile = path.join(workdir, 'supabase', 'local-editor-role.sql');
  writeFileSync(sqlFile, `INSERT INTO public.editorial_roles (user_id, role) VALUES ('${user.id}', 'chief_editor');\n`);
  runCli(['db', 'query', '--file', sqlFile]);
  return password;
}

async function main() {
  let context;
  try {
    context = run('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], { capture: true });
  } catch {
    throw new Error('Docker CLI/daemon is unavailable; local Supabase was not started and no target was contacted.');
  }
  const dockerEndpoint = (context.stdout ?? '').trim();
  if (context.status !== 0 || !dockerEndpoint.startsWith('unix://')) {
    throw new Error('A local Unix-socket Docker daemon is required. No remote container context is permitted.');
  }
  const dockerReady = run('docker', ['info', '--format', '{{.ServerVersion}}'], { capture: true });
  if (dockerReady.status !== 0) throw new Error('Docker daemon is not available; local Supabase was not started.');

  mkdirSync(workdir, { recursive: true });
  runCli(['init', '--force']);
  updateGeneratedConfig();
  prepareMigrations();

  console.log('Starting an isolated, disposable local Supabase stack (project ref is local-only).');
  localStarted = true;
  runCli(['start']);
  runCli(['db', 'reset']);
  const local = statusVariables();
  const storagePolicySql = readFileSync(path.join(repo, 'supabase/candidates/0004_storage_policies_dashboard.sql'), 'utf8');
  const storagePolicyFile = path.join(workdir, 'supabase', 'local-storage-policies.sql');
  writeFileSync(storagePolicyFile, storagePolicySql);
  runCli(['db', 'query', '--file', storagePolicyFile]);
  const editorPassword = await createLocalEditor(local);
  const { password: readerPassword } = await createLocalAuthUser(local, readerEmail, 'ordinary reader');

  const env = sanitizedEnvironment({
    BBK_E2E_TARGET: 'local',
    BBK_E2E_LOCAL_CONFIRMATION: 'I_APPROVE_LOCAL_TEST_DATA_ONLY',
    BBK_E2E_PROJECT_REF: projectRef,
    BBK_E2E_APP_URL: appUrl,
    BBK_E2E_LOCAL_URL: appUrl,
    BBK_E2E_SUPABASE_URL: local.url,
    BBK_E2E_SUPABASE_ANON_KEY: local.anonKey,
    BBK_E2E_EDITOR_EMAIL: officialEmail,
    BBK_E2E_EDITOR_PASSWORD: editorPassword,
    BBK_LOCAL_SUPABASE_URL: local.url,
    BBK_LOCAL_SUPABASE_ANON_KEY: local.anonKey,
    BBK_LOCAL_EDITOR_EMAIL: officialEmail,
    BBK_LOCAL_EDITOR_PASSWORD: editorPassword,
    BBK_LOCAL_READER_EMAIL: readerEmail,
    BBK_LOCAL_READER_PASSWORD: readerPassword,
    NEXT_PUBLIC_SITE_URL: appUrl,
    NEXT_PUBLIC_SUPABASE_URL: local.url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: local.anonKey,
  });
  const storageTests = run('npm', ['run', 'test:editorial:storage-integration'], { env });
  if (storageTests.status !== 0) failure = storageTests.status ?? 1;
  const tests = run('npm', ['run', 'test:e2e', '--', 'e2e/editorial-workflow.spec.ts'], { env });
  if (tests.status !== 0) failure = failure || tests.status || 1;
}

try {
  await main();
} catch (error) {
  console.error(`Local Editor E2E blocked: ${error instanceof Error ? error.message : 'unexpected local setup failure'}`);
  failure = failure || 1;
} finally {
  if (localStarted) {
    try {
      runCli(['stop', '--project-id', projectRef, '--no-backup']);
      console.log('Local Supabase stopped with --no-backup; local database/auth/storage volumes were deleted.');
    } catch {
      console.error('CLEANUP FAILURE: local Supabase volumes may remain; inspect and remove only the isolated local test stack.');
      failure = failure || 1;
    }
  }
  if (workdir.startsWith(path.join(repo, '.local-bbk-e2e-'))) {
    rmSync(workdir, { recursive: true, force: true });
  }
}

process.exitCode = failure;
