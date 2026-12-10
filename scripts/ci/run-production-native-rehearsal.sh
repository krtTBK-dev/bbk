#!/usr/bin/env bash
set -euo pipefail

# This script has no remote project ref, API token, or production credential.
# It starts a disposable Supabase Local Stack and only targets 127.0.0.1:54322.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TMP_ROOT="$RUNNER_TEMP"
if [[ -z "$TMP_ROOT" ]]; then TMP_ROOT="/tmp"; fi
RUN_ID="$GITHUB_RUN_ID"
if [[ -z "$RUN_ID" ]]; then RUN_ID="local"; fi
WORK_ROOT="$TMP_ROOT/bbk-native-supabase-$RUN_ID"
LOG_ROOT="$TMP_ROOT/bbk-native-supabase-logs-$RUN_ID"
LOCAL_DIR="$WORK_ROOT/local"
DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"

show_sql_diagnostic() {
  local log_file="$1"
  if [[ -s "$log_file" ]]; then
    grep -E '(^|[[:space:]])(ERROR|FATAL|DETAIL|HINT|CONTEXT):' "$log_file" | tail -n 60 || true
  fi
}

cleanup() {
  local status=$?
  set +e
  if [[ -d "$WORK_ROOT/supabase" ]]; then
    npx supabase --workdir "$WORK_ROOT" stop --no-backup >"$LOG_ROOT/stop.log" 2>&1
  fi
  rm -rf "$WORK_ROOT" "$LOG_ROOT"
  exit "$status"
}
trap cleanup EXIT

rm -rf "$WORK_ROOT" "$LOG_ROOT"
mkdir -p "$WORK_ROOT" "$LOG_ROOT" "$LOCAL_DIR"
unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_SERVICE_ROLE_KEY 2>/dev/null || true

command -v docker >/dev/null
command -v psql >/dev/null
npx supabase --version

# Initialize outside the repository so no project migrations, .env files, or
# credentials can be inherited by this isolated local-only rehearsal.
npx supabase --workdir "$WORK_ROOT" init >"$LOG_ROOT/init.log" 2>&1
npx supabase --workdir "$WORK_ROOT" start >"$LOG_ROOT/start.log" 2>&1 || {
  printf 'Supabase Local Stack failed to start. Full startup output was withheld.\n' >&2
  exit 21
}

# Target is pinned to loopback; this script never calls supabase link/db push,
# the Management API, or any remote project endpoint.
if [[ "$DB_URL" != "postgresql://postgres:postgres@127.0.0.1:54322/postgres" ]]; then
  printf 'Refusing unexpected local database target.\n' >&2
  exit 22
fi

psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
  --file "$ROOT/scripts/ci/bbk-production-local-platform-fixture.sql" \
  >"$LOG_ROOT/platform-fixture.log" 2>&1 || {
    printf 'Local production RLS fixture failed; safe PostgreSQL diagnostics follow.\n' >&2
    show_sql_diagnostic "$LOG_ROOT/platform-fixture.log" >&2
    exit 23
  }

# Use the exact approved provisioning SQL before the production baseline.
# It creates a NOLOGIN reader; no password or usable login is created locally.
psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
  --file "$ROOT/supabase/ops/bbk-backup-reader-provision.sql" \
  >"$LOG_ROOT/backup-reader-provision-local-only.log" 2>&1 || {
    printf 'Local backup-reader provisioning failed; safe PostgreSQL diagnostics follow.\\n' >&2
    show_sql_diagnostic "$LOG_ROOT/backup-reader-provision-local-only.log" >&2
    exit 28
  }

psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
  --file "$ROOT/supabase/production/0001_bbk_editorial_production_baseline.sql" \
  >"$LOG_ROOT/production-baseline.log" 2>&1 || {
    printf 'Current production baseline failed on native Supabase PostgreSQL; safe PostgreSQL diagnostics follow.\n' >&2
    show_sql_diagnostic "$LOG_ROOT/production-baseline.log" >&2
    exit 24
  }

# This is deliberately run against Local Stack only. In production, these same
# five policies are installed through Dashboard > Storage > Policies.
psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
  --file "$ROOT/supabase/production/0001_storage_policies_dashboard.sql" \
  >"$LOG_ROOT/storage-policies-local-only.log" 2>&1 || {
    printf 'Current production Storage policy definitions failed on local Storage; safe PostgreSQL diagnostics follow.\n' >&2
    show_sql_diagnostic "$LOG_ROOT/storage-policies-local-only.log" >&2
    exit 25
  }

psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
  --file "$ROOT/scripts/ci/test-backup-reader-schema-access.sql" \
  >"$LOG_ROOT/backup-reader-schema-access.log" 2>&1 || {
    printf 'Backup-reader application-schema access test failed; safe PostgreSQL diagnostics follow.\n' >&2
    show_sql_diagnostic "$LOG_ROOT/backup-reader-schema-access.log" >&2
    exit 27
  }

psql "$DB_URL" -X -v ON_ERROR_STOP=1 \
  --file "$ROOT/scripts/ci/assert-bbk-production-local-postflight.sql" \
  >"$LOG_ROOT/postflight.log" 2>&1 || {
    printf 'Native Supabase postflight failed; safe PostgreSQL diagnostics follow.\n' >&2
    show_sql_diagnostic "$LOG_ROOT/postflight.log" >&2
    exit 26
}

# Exercise the dedicated backup JWT against the real local Storage API.
# The test creates and deletes temporary Auth identities and a temporary object.
npx supabase --workdir "$WORK_ROOT" status -o env > "$LOG_ROOT/local-supabase-env" 2>/dev/null || {
  printf 'Unable to read local Supabase test credentials; Storage policy test cannot run.\n' >&2
  exit 29
}
chmod 600 "$LOG_ROOT/local-supabase-env"
set -a
source "$LOG_ROOT/local-supabase-env"
set +a
export BBK_LOCAL_SUPABASE_URL="${API_URL:-}"
export BBK_LOCAL_SUPABASE_ANON_KEY="${ANON_KEY:-}"
export BBK_LOCAL_SUPABASE_SERVICE_ROLE_KEY="${SERVICE_ROLE_KEY:-}"
if ! node "$ROOT/scripts/test-bbk-storage-backup-policy.mjs" > "$LOG_ROOT/storage-backup-policy.log" 2>&1; then
  printf 'Local Storage backup identity policy test failed; safe test diagnostics follow.\n' >&2
  grep -E "AssertionError|Error:|PASS:" "$LOG_ROOT/storage-backup-policy.log" | tail -n 40 >&2 || true
  exit 30
fi
grep "^PASS:" "$LOG_ROOT/storage-backup-policy.log"

printf 'PASS: native Supabase Local Stack accepted current production baseline.\n'
printf 'PASS: audited RLS event trigger/hash/ACL remained unchanged.\n'
printf 'PASS: all current public tables have RLS; public/private grants and projections verified.\n'
printf 'PASS: five current Storage policies installed locally and server-only readiness RPC returned true.\n'
printf 'PASS: dedicated backup JWT can list metadata only and cannot write Storage objects.\n'
printf 'LIMIT: local rehearsal is not a production backup/restore rehearsal and does not authorize deployment.\n'
