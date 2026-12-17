#!/usr/bin/env bash
set -Eeuo pipefail
set +x
umask 077

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TMP_ROOT="${RUNNER_TEMP:-/tmp}"
RUN_ID="${GITHUB_RUN_ID:-local}"
WORK_ROOT="$TMP_ROOT/bbk-readonly-pg-dump-$RUN_ID"
LOG_ROOT="$TMP_ROOT/bbk-readonly-pg-dump-logs-$RUN_ID"
DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
RESTORE_URL="postgresql://postgres:postgres@127.0.0.1:54322/bbk_backup_restore_test"
READER_URL="postgresql://127.0.0.1:54322/postgres"
RESTORE_READER_URL="postgresql://127.0.0.1:54322/bbk_backup_restore_test"
LOCAL_PGPASS="$WORK_ROOT/local.pgpass"
READER_PGPASS="$WORK_ROOT/reader.pgpass"
RAW_DIR="$WORK_ROOT/raw"
LOCAL_DIR="$WORK_ROOT/local"
LOCAL_RESTORE_DUMP="$LOCAL_DIR/restore-database.sql"
stage="runner setup"

show_sql_diagnostic() {
  local log_file="$1"
  if [[ -s "$log_file" ]]; then
    grep -E '(^|[[:space:]])(ERROR|FATAL|DETAIL|HINT|CONTEXT):' "$log_file" | tail -n 40 || true
  fi
}

cleanup() {
  local status=$?
  set +e
  if (( status != 0 )); then
    printf 'Local PostgreSQL backup/restore rehearsal failed at stage: %s (exit %s)\n' "$stage" "$status" >&2
    for log_file in "$LOG_ROOT"/*.log "$LOG_ROOT"/*.stderr; do
      [[ -s "$log_file" ]] || continue
      diagnostic="$(grep -Ei '(^|[[:space:]])(ERROR|FATAL|DETAIL|HINT|CONTEXT):|pg_dump: error:|psql: error:|permission denied|password authentication failed|must be owner|does not exist|already exists' "$log_file" | tail -n 30)"
      if [[ -n "$diagnostic" ]]; then
        printf '%s\n' "--- $(basename "$log_file") ---" "$diagnostic" >&2
      fi
    done
  fi
  if [[ -d "$WORK_ROOT/supabase" ]]; then
    npx supabase --workdir "$WORK_ROOT" stop --no-backup >"$LOG_ROOT/stop.log" 2>&1
  fi
  rm -rf "$WORK_ROOT" "$LOG_ROOT"
  exit "$status"
}
trap cleanup EXIT

rm -rf "$WORK_ROOT" "$LOG_ROOT"
mkdir -p "$WORK_ROOT" "$LOG_ROOT"
chmod 700 "$WORK_ROOT" "$LOG_ROOT"
unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_SERVICE_ROLE_KEY BBK_SUPABASE_DB_URL 2>/dev/null || true

stage="check local tooling"
command -v docker >/dev/null
command -v psql >/dev/null
npx supabase --version
docker run --rm postgres:17.12-bookworm pg_dump --version | grep -F 'PostgreSQL) 17.12'

npx supabase --workdir "$WORK_ROOT" init >"$LOG_ROOT/init.log" 2>&1
mkdir -p "$RAW_DIR" "$LOCAL_DIR"
chmod 700 "$RAW_DIR" "$LOCAL_DIR"
stage="start disposable Supabase Local Stack"
npx supabase --workdir "$WORK_ROOT" start >"$LOG_ROOT/start.log" 2>&1 || {
  printf 'Disposable Supabase Local Stack failed to start.\n' >&2
  exit 21
}

printf '127.0.0.1:54322:postgres:postgres:postgres\n' >"$LOCAL_PGPASS"
chmod 600 "$LOCAL_PGPASS"
export PGPASSFILE="$LOCAL_PGPASS"

# Verify PostgreSQL 17 role-attribute delegation in the disposable stack.
# This mirrors production's non-superuser postgres role having CREATEROLE+BYPASSRLS.
stage="test non-superuser CREATEROLE+BYPASSRLS delegation"
if ! psql "$DB_URL" -X -v ON_ERROR_STOP=1 <<'SQL' >"$LOG_ROOT/role-attribute-delegation.log" 2>&1
CREATE ROLE bbk_creator_capability_probe
  NOLOGIN NOINHERIT CREATEROLE BYPASSRLS NOSUPERUSER NOCREATEDB NOREPLICATION;
GRANT bbk_creator_capability_probe TO postgres WITH SET TRUE, INHERIT FALSE;
SET ROLE bbk_creator_capability_probe;
CREATE ROLE bbk_child_capability_probe
  NOLOGIN NOINHERIT BYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
RESET ROLE;
DO $role_capability_probe$
BEGIN
  IF (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname='bbk_creator_capability_probe')
     OR NOT (SELECT rolcreaterole AND rolbypassrls
             FROM pg_catalog.pg_roles WHERE rolname='bbk_creator_capability_probe') THEN
    RAISE EXCEPTION 'role capability parent is not the intended non-superuser CREATEROLE+BYPASSRLS role';
  END IF;
  IF (SELECT rolsuper OR NOT rolbypassrls OR rolcreaterole
      FROM pg_catalog.pg_roles WHERE rolname='bbk_child_capability_probe') THEN
    RAISE EXCEPTION 'created child role did not receive only the expected BYPASSRLS attribute';
  END IF;
END;
$role_capability_probe$;
CREATE ROLE bbk_creator_without_bypass_probe
  NOLOGIN NOINHERIT CREATEROLE NOBYPASSRLS NOSUPERUSER NOCREATEDB NOREPLICATION;
GRANT bbk_creator_without_bypass_probe TO postgres WITH SET TRUE, INHERIT FALSE;
SQL
then
  printf 'PostgreSQL role-attribute positive fixture failed.\n' >&2
  show_sql_diagnostic "$LOG_ROOT/role-attribute-delegation.log" >&2
  exit 38
fi
if psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
    -c 'SET ROLE bbk_creator_without_bypass_probe; CREATE ROLE bbk_no_bypass_child_probe NOLOGIN BYPASSRLS;' \
    >"$LOG_ROOT/role-without-bypass.stdout" 2>"$LOG_ROOT/role-without-bypass.stderr"; then
  printf 'CREATEROLE without BYPASSRLS unexpectedly created a BYPASSRLS role.\n' >&2
  exit 39
fi
psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
  -c 'DROP ROLE bbk_child_capability_probe, bbk_creator_capability_probe, bbk_creator_without_bypass_probe' \
  >"$LOG_ROOT/role-attribute-cleanup.log" 2>&1
printf 'PASS: non-superuser CREATEROLE+BYPASSRLS can create a BYPASSRLS role without SUPERUSER.\n'
printf 'PASS: CREATEROLE without BYPASSRLS cannot create a BYPASSRLS role.\n'

stage="install local RLS fixture"
# Install the same production RLS event-trigger function used by the live
# project, then build a tiny disposable application schema with RLS enabled.
if ! psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
    --file "$ROOT/scripts/ci/bbk-production-local-platform-fixture.sql" \
    >"$LOG_ROOT/rls-fixture.log" 2>&1; then
  printf 'Local RLS platform fixture failed; safe PostgreSQL diagnostics follow.\n' >&2
  show_sql_diagnostic "$LOG_ROOT/rls-fixture.log" >&2
  exit 30
fi

stage="create local backup schema fixtures"
if ! psql "$DB_URL" -X -v ON_ERROR_STOP=1 <<'SQL' >"$LOG_ROOT/setup.sql.log" 2>&1
CREATE SCHEMA bbk_internal AUTHORIZATION postgres;
CREATE SCHEMA bbk_public_projection AUTHORIZATION postgres;

CREATE TABLE public.backup_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO public.backup_probe(id,payload)
VALUES (1,'first-row'),(2,'second-row');

CREATE TABLE bbk_internal.backup_private_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO bbk_internal.backup_private_probe(id,payload)
VALUES (1,'private-row');

CREATE TABLE bbk_public_projection.backup_projection_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO bbk_public_projection.backup_projection_probe(id,payload)
VALUES (1,'projection-row');

CREATE POLICY backup_probe_deny_all ON public.backup_probe
  FOR SELECT TO PUBLIC USING (false);
SQL
then
  printf 'Local pg_dump fixture setup failed; safe PostgreSQL diagnostics follow.\n' >&2
  show_sql_diagnostic "$LOG_ROOT/setup.sql.log" >&2
  exit 31
fi

stage="provision NOLOGIN backup reader"
# Exercise the exact production provisioning SQL. It creates no password and
# leaves the role NOLOGIN; the test activates it with a disposable local secret.
if ! psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
    --file "$ROOT/supabase/ops/bbk-backup-reader-provision.sql" \
    >"$LOG_ROOT/provision-backup-reader.log" 2>&1; then
  printf 'Local backup-reader provisioning SQL failed; safe PostgreSQL diagnostics follow.\n' >&2
  show_sql_diagnostic "$LOG_ROOT/provision-backup-reader.log" >&2
  exit 32
fi

stage="assert provisioning leaves backup reader NOLOGIN"
reader_login_before="$(psql "$DB_URL" -X -A -t -q -v ON_ERROR_STOP=1 -c "SELECT rolcanlogin FROM pg_catalog.pg_roles WHERE rolname='bbk_backup_reader'")"
[[ "$reader_login_before" == 'f' ]] || {
  printf 'Provisioning must leave bbk_backup_reader NOLOGIN until separate operator activation.\n' >&2
  exit 37
}

stage="install production Auth identity manifest in disposable local fixture"
# The capability assertion expects the same Auth inventory function installed
# by production migration 0004. Apply it only to this loopback-only Supabase
# Local Stack after the backup role and schema fixtures have been created.
if ! psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
    --file "$ROOT/supabase/production/0004_bbk_auth_identity_backup_manifest.sql" \
    >"$LOG_ROOT/auth-identity-manifest-local-only.log" 2>&1; then
  printf 'Local Auth identity manifest migration failed; safe PostgreSQL diagnostics follow.\n' >&2
  show_sql_diagnostic "$LOG_ROOT/auth-identity-manifest-local-only.log" >&2
  exit 40
fi

stage="verify future default privileges"
if ! psql "$DB_URL" -X -v ON_ERROR_STOP=1 <<'SQL' >"$LOG_ROOT/future-default-privileges.log" 2>&1
CREATE TABLE public.backup_future_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO public.backup_future_probe(id,payload) VALUES (1,'future-default-grant');
SQL
then
  printf 'Local future default-privilege probe failed; safe PostgreSQL diagnostics follow.\n' >&2
  show_sql_diagnostic "$LOG_ROOT/future-default-privileges.log" >&2
  exit 33
fi

printf '127.0.0.1:54322:postgres:bbk_backup_reader:local-only-test-password-not-for-production
127.0.0.1:54322:bbk_backup_restore_test:bbk_backup_reader:local-only-test-password-not-for-production\n' >"$READER_PGPASS"
chmod 600 "$READER_PGPASS"
export PGPASSFILE="$READER_PGPASS"

# Production provisioning deliberately leaves this role NOLOGIN. The local
# regression fixture activates it with a test-only password; no production
# credential is generated or used here.
stage="activate LOGIN only in disposable local fixture"
if ! psql "$DB_URL" -X -v ON_ERROR_STOP=1 <<'SQL' >"$LOG_ROOT/activate-local-reader.log" 2>&1
ALTER ROLE bbk_backup_reader LOGIN PASSWORD 'local-only-test-password-not-for-production';
SQL
then
  printf 'Local-only backup-reader LOGIN activation failed.\n' >&2
  exit 36
fi

export PGOPTIONS='-c default_transaction_read_only=on'

stage="verify read-only backup reader capabilities"
if ! psql "$READER_URL" -X -U bbk_backup_reader -v ON_ERROR_STOP=1 \
    --file "$ROOT/scripts/ci/assert-bbk-backup-reader.sql" \
    >"$LOG_ROOT/backup-role-guard.log" 2>&1; then
  printf 'Backup-reader capability guard failed; safe PostgreSQL diagnostics follow.\n' >&2
  show_sql_diagnostic "$LOG_ROOT/backup-role-guard.log" >&2
  exit 3
fi

rls_enabled="$(psql "$DB_URL" -X -A -t -q -v ON_ERROR_STOP=1 \
  -c "SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid='public.backup_probe'::regclass")"
[[ "$rls_enabled" == 't' ]] || {
  printf 'The RLS fixture did not enable row-level security on backup_probe.\\n' >&2
  exit 29
}

inventory_counts="$(psql "$READER_URL" -X -A -t -q -F '|' -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 -c 'SELECT auth_user_count,storage_bucket_count,storage_object_count,large_object_count FROM bbk_internal.bbk_backup_platform_inventory()')"
[[ "$inventory_counts" =~ ^[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+$ ]] || {
  printf 'Backup reader could not call the narrow platform inventory function.\n' >&2
  exit 34
}

reader_count="$(psql "$READER_URL" -X -A -t -q -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public.backup_probe')"
[[ "$reader_count" == '2' ]] || {
  printf 'Read-only backup principal did not export all RLS-protected rows.\n' >&2
  exit 22
}
future_count="$(psql "$READER_URL" -X -A -t -q -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public.backup_future_probe')"
[[ "$future_count" == '1' ]] || {
  printf 'Read-only backup principal did not receive default SELECT on future postgres-owned tables.\n' >&2
  exit 26
}
private_count="$(psql "$READER_URL" -X -A -t -q -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM bbk_internal.backup_private_probe')"
projection_count="$(psql "$READER_URL" -X -A -t -q -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM bbk_public_projection.backup_projection_probe')"
[[ "$private_count" == '1' && "$projection_count" == '1' ]] || {
  printf 'Read-only backup principal did not receive SELECT on existing private BBK schemas.\n' >&2
  exit 27
}
if env -u PGOPTIONS psql "$READER_URL" -X -q -U bbk_backup_reader -v ON_ERROR_STOP=1 \
    -c "INSERT INTO public.backup_probe(id,payload) VALUES (99,'must-fail')" \
    >"$LOG_ROOT/write-attempt.stdout" 2>"$LOG_ROOT/write-attempt.stderr"; then
  printf 'Read-only backup principal unexpectedly accepted INSERT.\n' >&2
  exit 23
fi
if env -u PGOPTIONS psql "$READER_URL" -X -q -U bbk_backup_reader -v ON_ERROR_STOP=1 \
    -c 'SET ROLE postgres' >"$LOG_ROOT/set-role.stdout" 2>"$LOG_ROOT/set-role.stderr"; then
  printf 'Backup principal unexpectedly accepted SET ROLE postgres.\n' >&2
  exit 24
fi

stage="run PostgreSQL 17.12 pg_dump without role escalation"
docker run --rm --network host --user "$(id -u):$(id -g)" \
  -v "$RAW_DIR:/backup:rw" \
  -v "$WORK_ROOT:/run/bbk-secrets:ro" \
  -e PGHOST=127.0.0.1 -e PGPORT=54322 -e PGUSER=bbk_backup_reader \
  -e PGDATABASE=postgres -e PGSSLMODE=disable \
  -e PGOPTIONS='-c default_transaction_read_only=on' \
  -e PGPASSFILE=/run/bbk-secrets/reader.pgpass \
  postgres:17.12-bookworm pg_dump \
    --schema=public --schema=bbk_internal --schema=bbk_public_projection \
    --file=/backup/database.raw.sql --format=plain --verbose \
  >"$LOG_ROOT/pg_dump.log" 2>&1

[[ -s "$RAW_DIR/database.raw.sql" ]]
stage="prepare portable application-schema restore dump"
python3 "$ROOT/scripts/ci/prepare-local-restore-dump.py" \
  "$RAW_DIR/database.raw.sql" "$RAW_DIR/database.sql" \
  >"$LOG_ROOT/prepare-restore-dump.log" 2>&1
chmod 600 "$RAW_DIR/database.sql"
cp "$RAW_DIR/database.sql" "$LOCAL_RESTORE_DUMP"

[[ -s "$RAW_DIR/database.sql" ]]
! grep -Eiq '(^|[[:space:]])SET[[:space:]]+ROLE[[:space:]]+postgres' "$RAW_DIR/database.sql"
grep -Fq 'backup_probe' "$RAW_DIR/database.sql"
grep -Fq 'first-row' "$RAW_DIR/database.sql"
grep -Fq 'private-row' "$RAW_DIR/database.sql"
grep -Fq 'projection-row' "$RAW_DIR/database.sql"
grep -Fq 'future-default-grant' "$RAW_DIR/database.sql"

# The read-only setting applies only to the backup-reader and pg_dump phase.
# Restore setup is deliberately writable, but remains confined to Local Stack.
unset PGOPTIONS

stage="create isolated restore database"
psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
  -c 'CREATE DATABASE bbk_backup_restore_test' \
  >"$LOG_ROOT/create-restore-db.log" 2>&1
psql "$RESTORE_URL" -X -v ON_ERROR_STOP=1 <<'SQL' >"$LOG_ROOT/restore-platform-fixture.log" 2>&1
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY);
CREATE TABLE storage.objects(id uuid PRIMARY KEY, bucket_id text);
SQL
psql "$RESTORE_URL" -X -v ON_ERROR_STOP=1 \
  -c 'DROP SCHEMA public CASCADE' \
  >"$LOG_ROOT/drop-restore-public.log" 2>&1
stage="restore application-schema SQL dump locally"
if ! psql "$RESTORE_URL" -X --single-transaction -v ON_ERROR_STOP=1 \
    --file "$LOCAL_RESTORE_DUMP" \
    >"$LOG_ROOT/restore.sql.log" 2>&1; then
  printf 'Restore failed; safe DDL context around the rejected ACL statement follows.\\n' >&2
  python3 - "$LOG_ROOT/restore.sql.log" "$LOCAL_RESTORE_DUMP" <<'PY'
import pathlib, re, sys
log_path, dump_path = map(pathlib.Path, sys.argv[1:])
log = log_path.read_text(errors="replace")
dump = dump_path.read_text(errors="replace").splitlines()
match = re.search(r"database\.sql:(\d+):\s+ERROR", log)
if match:
    line_no = int(match.group(1))
    print(f"Rejected dump statement at line {line_no}:", file=sys.stderr)
    for index in range(max(0, line_no - 3), min(len(dump), line_no + 2)):
        statement = dump[index].strip()
        if statement:
            print(f"{index + 1}: {statement[:500]}", file=sys.stderr)
else:
    print("No source line number was present in the restore diagnostic.", file=sys.stderr)
PY
  show_sql_diagnostic "$LOG_ROOT/restore.sql.log" >&2
  exit 38
fi

psql "$RESTORE_URL" -X -v ON_ERROR_STOP=1 <<'SQL' >"$LOG_ROOT/restore-event-trigger.log" 2>&1
DROP EVENT TRIGGER IF EXISTS ensure_rls;
CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE','CREATE TABLE AS','SELECT INTO')
  EXECUTE FUNCTION public.rls_auto_enable();
SQL

stage="verify restored rows, RLS and trigger identity"
restore_assert="$(psql "$RESTORE_URL" -X -A -t -q -v ON_ERROR_STOP=1 <<'SQL'
SELECT
  (SELECT count(*) FROM public.backup_probe) = 2
  AND (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid='public.backup_probe'::regclass)
  AND (SELECT count(*) FROM bbk_internal.backup_private_probe) = 1
  AND (SELECT count(*) FROM bbk_public_projection.backup_projection_probe) = 1
  AND (SELECT pg_catalog.md5(prosrc) FROM pg_catalog.pg_proc WHERE oid='public.rls_auto_enable()'::regprocedure)
      = '23eb07c247315e6487a266866af55de5'
  AND EXISTS (
    SELECT 1 FROM pg_catalog.pg_event_trigger e
    WHERE e.evtname='ensure_rls'
      AND e.evtenabled='O'
      AND e.evtfoid='public.rls_auto_enable()'::regprocedure
  )
  AND pg_catalog.has_function_privilege('bbk_backup_reader','bbk_internal.bbk_backup_platform_inventory()','EXECUTE');
SQL
)"
[[ "$restore_assert" == 't' ]] || {
  printf 'Restored database failed row, RLS, schema or event-trigger assertions.\n' >&2
  exit 25
}

# Verify schema-scoped default ACLs survive the dump/restore, not just the
# current table ACLs. These are disposable rows and are written only locally.
psql "$RESTORE_URL" -X -v ON_ERROR_STOP=1 <<'SQL' >"$LOG_ROOT/restore-future-defaults.log" 2>&1
CREATE TABLE public.backup_restore_future_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO public.backup_restore_future_probe VALUES (1,'restored-public-default');

CREATE TABLE bbk_internal.backup_restore_future_private_probe (
  id integer PRIMARY KEY,
  payload text NOT NULL
);
INSERT INTO bbk_internal.backup_restore_future_private_probe VALUES (1,'restored-private-default');
SQL
stage="verify restored reader future-table access"
restored_default_count="$(psql "$RESTORE_READER_URL" -X -A -t -q -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public.backup_restore_future_probe')"
restored_private_default_count="$(psql "$RESTORE_READER_URL" -X -A -t -q -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM bbk_internal.backup_restore_future_private_probe')"
[[ "$restored_default_count" == '1' && "$restored_private_default_count" == '1' ]] || {
  printf 'Restored default SELECT ACLs for future public/private tables did not survive.\n' >&2
  exit 28
}

stage="verify restored platform inventory function"
restore_inventory_counts="$(psql "$RESTORE_READER_URL" -X -A -t -q -F '|' -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 \
  -c 'SELECT auth_user_count,storage_bucket_count,storage_object_count,large_object_count FROM bbk_internal.bbk_backup_platform_inventory()')"
[[ "$restore_inventory_counts" =~ ^[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+$ ]] || {
  printf 'Restored backup reader cannot call the platform inventory function.\n' >&2
  exit 35
}

reader_restore_count="$(psql "$RESTORE_READER_URL" -X -A -t -q -U bbk_backup_reader \
  -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public.backup_probe')"
[[ "$reader_restore_count" == '2' ]]

printf 'PASS: local restore omitted only explicit Supabase platform default ACLs; postgres-owned BBK ACLs retained.\n'
printf 'PASS: provisioning created bbk_backup_reader as NOLOGIN before separate local test activation.\n'
printf 'PASS: PostgreSQL 17.12 pg_dump used bbk_backup_reader without SET ROLE postgres.\n'
printf 'PASS: BYPASSRLS read-only principal exported RLS-protected rows and rejected INSERT/SET ROLE.\n'
printf 'PASS: reader called the narrow platform inventory function without direct Auth/Storage schema access.\n'
printf 'PASS: provisioning granted existing private-schema SELECT and future postgres default SELECT.\n'
printf 'PASS: restored default SELECT ACLs survived for new public/private application tables.\n'
printf 'PASS: public + private application schemas, ACLs, row data and RLS event-trigger function restored.\n'
