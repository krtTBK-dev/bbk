#!/usr/bin/env bash
# Manual GitHub-hosted Ubuntu rehearsal. Remote DB commands are SELECT/pg_dump only.
# All SQL restores, DDL, and candidate migrations target the disposable local stack.
set -Eeuo pipefail
set +x
umask 077

: "${BBK_PROJECT_REF:?BBK_PROJECT_REF is required}"
: "${BBK_SUPABASE_DB_URL:?BBK_SUPABASE_DB_URL is required}"
: "${BBK_BACKUP_AGE_RECIPIENT:?BBK_BACKUP_AGE_RECIPIENT is required}"
: "${BBK_WORK_ROOT:?BBK_WORK_ROOT is required}"
: "${BBK_LOCAL_PROJECT_DIR:?BBK_LOCAL_PROJECT_DIR is required}"
: "${GITHUB_RUN_ID:?GITHUB_RUN_ID is required}"
: "${GITHUB_WORKSPACE:?GITHUB_WORKSPACE is required}"

readonly EXPECTED_PROJECT_REF='mplzoqudbzrevhehghbc'
readonly RAW_DIR="$BBK_WORK_ROOT/raw"
readonly LOG_DIR="$BBK_WORK_ROOT/logs"
readonly OUT_DIR="$BBK_WORK_ROOT/encrypted"
readonly LOCAL_DIR="$BBK_WORK_ROOT/local"
readonly LOCAL_PGPASS="$BBK_WORK_ROOT/local-pgpass"
readonly AUDIT_SQL="$BBK_WORK_ROOT/catalog-audit.sql"
readonly RESULT_JSON="$BBK_WORK_ROOT/result.json"
readonly ARCHIVE="$OUT_DIR/bbk-db-backup-${GITHUB_RUN_ID}.tar.gz"
readonly CIPHERTEXT="$ARCHIVE.age"

mkdir -p "$RAW_DIR" "$LOG_DIR" "$OUT_DIR" "$LOCAL_DIR"
chmod 700 "$BBK_WORK_ROOT" "$RAW_DIR" "$LOG_DIR" "$OUT_DIR" "$LOCAL_DIR"

backup_status='not_started'
audit_status='not_started'
restore_status='not_started'
source_restore_match='not_started'
local_candidate_status='not_started'
platform_managed_data_status='not_started'
storage_object_bytes_status='not_started'
encryption_status='not_started'

write_result() {
  python3 - "$RESULT_JSON" "$BBK_PROJECT_REF" "$GITHUB_RUN_ID" \
    "$backup_status" "$audit_status" "$restore_status" \
    "$source_restore_match" "$local_candidate_status" \
    "$platform_managed_data_status" "$storage_object_bytes_status" "$encryption_status" <<'PY'
import json, pathlib, sys
path, ref, run_id, *statuses = sys.argv[1:]
keys = [
    'database_backup_roles_schema_data', 'source_catalog_audit', 'local_stack_restore',
    'source_to_local_catalog_match', 'local_only_candidate_migrations_and_postflight',
    'auth_storage_large_object_empty_gate', 'storage_object_bytes_separate_path', 'age_encryption',
]
result = {
    'project_ref': ref,
    'github_run_id': run_id,
    'statuses': dict(zip(keys, statuses, strict=True)),
    'scope': 'Database logical dump and disposable-local-stack rehearsal only; no production writes, migration, import, Auth/Storage write, or deployment.',
    'limitations': [
        'Supabase CLI excludes managed schemas and event triggers from its schema dump; the reviewed ensure_rls trigger fixture is recreated locally after its source fingerprint is checked.',
        'This logical dump includes only the BBK application schemas public, bbk_internal and bbk_public_projection. Supabase-managed auth/storage schemas and extensions are not dumped.',
        'The workflow fails closed unless auth.users, storage.buckets, storage.objects and PostgreSQL large objects are all empty. Storage object bytes are not included.',
        'The encrypted artifact requires offline SHA-256 verification and decryption by the separately-held age identity before acceptance.',
    ],
}
pathlib.Path(path).write_text(json.dumps(result, indent=2) + '\n')
PY
}

mark_failed() {
  case "$1" in
    backup) backup_status='failed' ;;
    audit) audit_status='failed' ;;
    restore) restore_status='failed' ;;
    compare) source_restore_match='failed' ;;
    candidate) local_candidate_status='failed' ;;
    storage) storage_object_bytes_status='failed_nonempty_or_unverified' ;;
    encryption) encryption_status='failed' ;;
  esac
}

[[ "$BBK_PROJECT_REF" == "$EXPECTED_PROJECT_REF" ]] || {
  printf 'Refusing: project ref does not match the fixed BBK project.\n' >&2
  exit 2
}
[[ -f "$BBK_LOCAL_PROJECT_DIR/supabase/config.toml" || -f "$BBK_LOCAL_PROJECT_DIR/supabase/config.jsonc" ]] || {
  printf 'Refusing: disposable Supabase Local Stack config is missing.\n' >&2
  exit 2
}
[[ "${BBK_LOCAL_STACK_STARTED:-false}" == 'true' ]] || {
  printf 'Refusing: workflow did not confirm that Supabase Local Stack started.\n' >&2
  exit 2
}

# Accept only the BBK session-pooler URI. It is kept in the secret environment;
# neither it nor command output containing it is printed, archived, or uploaded.
if ! python3 - <<'PY'
import os, sys
from urllib.parse import urlsplit, unquote, parse_qs
expected = 'mplzoqudbzrevhehghbc'
try:
    u = urlsplit(os.environ['BBK_SUPABASE_DB_URL'])
    valid = (
        u.scheme in ('postgres', 'postgresql')
        and (u.hostname or '').endswith('.pooler.supabase.com')
        and unquote(u.username or '') == f'bbk_backup_reader.{expected}'
        and u.port == 5432 and u.path == '/postgres'
        and parse_qs(u.query).get('sslmode', [''])[0] in ('require', 'verify-full')
        and bool(u.password)
    )
except Exception:
    valid = False
sys.exit(0 if valid else 1)
PY
then
  printf 'Refusing: DB secret must use the BBK read-only Session Pooler role (port 5432, postgres DB, sslmode=require/verify-full). URI was not displayed.\n' >&2
  exit 2
fi
[[ "$BBK_BACKUP_AGE_RECIPIENT" =~ ^age1[0-9a-z]+$ ]] || {
  printf 'Refusing: BBK_BACKUP_AGE_RECIPIENT is missing or malformed.\n' >&2
  exit 2
}

# Defense in depth: BYPASSRLS is required for complete logical reads, but this
# principal has no write/create/ownership/role-membership capability. Every
# remote libpq transaction is forced read-only. pg_dump runs without --role.
export PGOPTIONS='-c default_transaction_read_only=on'
cat > "$LOCAL_DIR/readonly-role-guard.sql" <<'SQL'
DO $readonly_guard$
DECLARE
  r pg_catalog.pg_roles%ROWTYPE;
BEGIN
  SELECT * INTO STRICT r FROM pg_catalog.pg_roles WHERE rolname = current_user;
  IF current_user <> 'bbk_backup_reader'
     OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication
     OR NOT r.rolbypassrls OR r.rolinherit
     OR pg_catalog.has_database_privilege(current_user, current_database(), 'CREATE')
     OR pg_catalog.pg_has_role(current_user, 'postgres', 'MEMBER')
     OR pg_catalog.pg_has_role(current_user, 'service_role', 'MEMBER')
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid)
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_namespace n
       WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
         AND pg_catalog.has_schema_privilege(current_user, n.oid, 'CREATE')
     )
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_class c
       WHERE c.relkind IN ('r','p','S','v','m','f')
         AND (c.relowner = r.oid
           OR (c.relkind = 'S' AND pg_catalog.has_sequence_privilege(current_user, c.oid, 'UPDATE'))
           OR (c.relkind <> 'S' AND (
             pg_catalog.has_table_privilege(current_user, c.oid, 'INSERT')
             OR pg_catalog.has_table_privilege(current_user, c.oid, 'UPDATE')
             OR pg_catalog.has_table_privilege(current_user, c.oid, 'DELETE')
             OR pg_catalog.has_table_privilege(current_user, c.oid, 'TRUNCATE')
             OR pg_catalog.has_table_privilege(current_user, c.oid, 'TRIGGER')
           )))
     )
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_proc p
       JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection')
         AND p.prosecdef
         AND pg_catalog.has_function_privilege(current_user, p.oid, 'EXECUTE')
     ) THEN
    RAISE EXCEPTION 'BBK backup login failed the BYPASSRLS + read-only-only capability guard';
  END IF;
END;
$readonly_guard$;
SQL
if ! psql "$BBK_SUPABASE_DB_URL" -X -q -v ON_ERROR_STOP=1 \
    -f "$LOCAL_DIR/readonly-role-guard.sql" > /dev/null 2> "$LOG_DIR/readonly-role-guard.log"; then
  printf 'Database login failed the read-only role guard; raw database error was suppressed.\n' >&2
  exit 3
fi

cat > "$AUDIT_SQL" <<'SQL'
SELECT jsonb_build_object(
  'public_relations', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'name', c.relname, 'kind', c.relkind, 'owner', r.rolname,
      'rls', c.relrowsecurity, 'force_rls', c.relforcerowsecurity,
      'definition', CASE WHEN c.relkind IN ('v','m') THEN pg_catalog.pg_get_viewdef(c.oid, true) ELSE NULL END
    ) ORDER BY c.relname)
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_roles AS r ON r.oid = c.relowner
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection')
      AND c.relkind IN ('r','p','v','m','S','f')
  ), '[]'::jsonb),
  'public_functions', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'signature', n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')',
      'owner', r.rolname, 'language', l.lanname, 'security_definer', p.prosecdef,
      'config', p.proconfig, 'acl', p.proacl::text, 'body_md5', pg_catalog.md5(p.prosrc)
    ) ORDER BY p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid))
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    JOIN pg_catalog.pg_roles AS r ON r.oid = p.proowner
    JOIN pg_catalog.pg_language AS l ON l.oid = p.prolang
    WHERE n.nspname IN ('public','bbk_internal','bbk_public_projection')
      AND p.prokind IN ('f','p')
  ), '[]'::jsonb),
  'public_policies', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'schema', p.schemaname, 'table', p.tablename, 'name', p.policyname,
      'permissive', p.permissive, 'roles', to_jsonb(p.roles), 'command', p.cmd,
      'using', p.qual, 'check', p.with_check
    ) ORDER BY p.schemaname, p.tablename, p.policyname)
    FROM pg_catalog.pg_policies AS p
    WHERE p.schemaname IN ('public','bbk_internal','bbk_public_projection')
  ), '[]'::jsonb),
  'event_triggers', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'name', e.evtname, 'event', e.evtevent, 'enabled', e.evtenabled,
      'tags', to_jsonb(e.evttags), 'owner', owner_role.rolname,
      'function', fn_ns.nspname || '.' || fn.proname || '(' || pg_catalog.pg_get_function_identity_arguments(fn.oid) || ')',
      'function_owner', fn_owner.rolname, 'function_security_definer', fn.prosecdef,
      'function_config', fn.proconfig, 'function_body_md5', pg_catalog.md5(fn.prosrc)
    ) ORDER BY e.evtname)
    FROM pg_catalog.pg_event_trigger AS e
    JOIN pg_catalog.pg_roles AS owner_role ON owner_role.oid = e.evtowner
    JOIN pg_catalog.pg_proc AS fn ON fn.oid = e.evtfoid
    JOIN pg_catalog.pg_namespace AS fn_ns ON fn_ns.oid = fn.pronamespace
    JOIN pg_catalog.pg_roles AS fn_owner ON fn_owner.oid = fn.proowner
  ), '[]'::jsonb),
  'auth_user_count', (SELECT count(*) FROM auth.users),
  'storage_bucket_count', (SELECT count(*) FROM storage.buckets),
  'storage_object_count', (SELECT count(*) FROM storage.objects),
  'large_object_count', (SELECT count(*) FROM pg_catalog.pg_largeobject_metadata),
  'application_extensions', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'name', e.extname, 'version', e.extversion, 'schema', n.nspname
    ) ORDER BY e.extname)
    FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace
  ), '[]'::jsonb)
)::text;
SQL

# Source preflight reads catalog metadata plus exact counts from platform-managed
# tables. BYPASSRLS is required so RLS-filtered rows cannot appear as false zero.
if ! psql "$BBK_SUPABASE_DB_URL" -X -A -t -q -v ON_ERROR_STOP=1 \
    -f "$AUDIT_SQL" > "$RAW_DIR/source-audit-before.json" 2> "$LOG_DIR/source-audit-before.log"; then
  mark_failed audit
  write_result
  printf 'Source metadata preflight failed; raw database error was suppressed.\n' >&2
  exit 10
fi

# Compatibility check for the protected event-trigger and function security shape.
if ! python3 - "$RAW_DIR/source-audit-before.json" <<'PY'
import json, pathlib, sys
value = json.loads(pathlib.Path(sys.argv[1]).read_text())
triggers = [x for x in value['event_triggers'] if x['name'] == 'ensure_rls']
valid = (
    len(triggers) == 1
    and triggers[0]['event'] == 'ddl_command_end'
    and triggers[0]['enabled'] == 'O'
    and set(triggers[0]['tags'] or []) == {'CREATE TABLE','CREATE TABLE AS','SELECT INTO'}
    and triggers[0]['function'] == 'public.rls_auto_enable()'
    and triggers[0]['function_owner'] == 'postgres'
    and triggers[0]['function_security_definer'] is True
    and triggers[0]['function_config'] == ['search_path=pg_catalog']
)
sys.exit(0 if valid else 1)
PY
then
  mark_failed audit
  write_result
  printf 'Source ensure_rls trigger/security metadata differs from the required safe shape; no SQL was changed.\n' >&2
  exit 11
fi

auth_count="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["auth_user_count"])' "$RAW_DIR/source-audit-before.json")"
bucket_count="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["storage_bucket_count"])' "$RAW_DIR/source-audit-before.json")"
storage_count="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["storage_object_count"])' "$RAW_DIR/source-audit-before.json")"
large_object_count="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["large_object_count"])' "$RAW_DIR/source-audit-before.json")"

if [[ "$auth_count" == '0' && "$bucket_count" == '0' && "$storage_count" == '0' && "$large_object_count" == '0' ]]; then
  platform_managed_data_status='pass_auth_users_storage_objects_large_objects_all_zero'
  storage_object_bytes_status='pass_no_storage_bytes_exist'
else
  platform_managed_data_status='failed_auth_or_storage_or_large_object_data_present'
  storage_object_bytes_status='failed_storage_backup_path_not_implemented'
  mark_failed storage
  write_result
  printf 'Refusing: Auth users, Storage buckets/objects or large objects exist outside this application-schema backup scope. No dump has been created.\n' >&2
  exit 14
fi

# Supabase CLI's stock db dump forces --role postgres. Use a PostgreSQL 17.12
# pg_dump client directly instead. It is pinned to the BBK application schema
# allowlist; managed auth/storage/extension schemas are not part of this dump.
python3 - "$BBK_SUPABASE_DB_URL" "$LOCAL_DIR/remote.pgpass" "$LOCAL_DIR/remote.pg.env" <<'PY'
import pathlib, shlex, sys
from urllib.parse import urlsplit, unquote, parse_qs
u = urlsplit(sys.argv[1])
def esc(v):
    return v.replace('\\', '\\\\').replace(':', '\\:')
pgpass_line = ':'.join(esc(v) for v in [
    u.hostname or '', str(u.port or 5432), unquote((u.path or '/postgres').lstrip('/')),
    unquote(u.username or ''), unquote(u.password or '')
])
pass_file = pathlib.Path(sys.argv[2])
pass_file.write_text(pgpass_line + '\n')
pass_file.chmod(0o600)
values = {
    'PGHOST': u.hostname or '',
    'PGPORT': str(u.port or 5432),
    'PGUSER': unquote(u.username or ''),
    'PGDATABASE': unquote((u.path or '/postgres').lstrip('/')),
    'PGSSLMODE': parse_qs(u.query).get('sslmode', ['require'])[0],
}
env_file = pathlib.Path(sys.argv[3])
env_file.write_text('\n'.join(f'{key}={shlex.quote(value)}' for key, value in values.items()) + '\n')
env_file.chmod(0o600)
PY
set -a
source "$LOCAL_DIR/remote.pg.env"
set +a
if ! docker run --rm --network host --user "$(id -u):$(id -g)" \
    -v "$RAW_DIR:/backup:rw" -v "$LOCAL_DIR:/run/bbk-secrets:ro" \
    -e PGHOST -e PGPORT -e PGUSER -e PGDATABASE -e PGSSLMODE -e PGOPTIONS \
    -e PGPASSFILE=/run/bbk-secrets/remote.pgpass \
    postgres:17.12-bookworm pg_dump \
      --schema=public --schema=bbk_internal --schema=bbk_public_projection \
      --lock-wait-timeout=30s --file=/backup/database.sql --format=plain --verbose \
    > "$LOG_DIR/dump-application-schemas.log" 2>&1; then
  mark_failed backup
  write_result
  printf 'PostgreSQL 17.12 application-schema dump failed; raw client output was suppressed.\n' >&2
  exit 12
fi
[[ -s "$RAW_DIR/database.sql" ]] || {
  mark_failed backup; write_result
  printf 'Application schema dump output is missing or empty.\n' >&2
  exit 13
}
chmod 600 "$RAW_DIR/database.sql"
(cd "$RAW_DIR" && sha256sum database.sql > SHA256SUMS)
backup_status='pass_application_schema_dump_no_role_escalation'

if psql "$BBK_SUPABASE_DB_URL" -X -A -t -q -v ON_ERROR_STOP=1 \
    -f "$AUDIT_SQL" > "$RAW_DIR/source-audit-after.json" 2> "$LOG_DIR/source-audit-after.log" \
  && cmp -s "$RAW_DIR/source-audit-before.json" "$RAW_DIR/source-audit-after.json"; then
  audit_status='pass_source_catalog_unchanged'
else
  mark_failed audit
  audit_status='failed_source_catalog_changed_or_recheck_error'
fi

# Keep remote commands read-only; local migration rehearsal needs local write access.
unset PGOPTIONS

# Restore only into Supabase Local Stack. Recreate the audited event trigger
# from the source profile after restore, regardless of whether pg_dump included
# it in this PostgreSQL-version-specific application-schema snapshot.
cat > "$LOCAL_DIR/restore-ensure-rls-local-only.sql" <<'SQL'
DROP EVENT TRIGGER IF EXISTS ensure_rls;
CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  EXECUTE FUNCTION public.rls_auto_enable();
SQL
printf '127.0.0.1:54322:postgres:postgres:postgres\n' > "$LOCAL_PGPASS"
chmod 600 "$LOCAL_PGPASS"
export PGPASSFILE="$LOCAL_PGPASS"
if psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
    --single-transaction --set ON_ERROR_STOP=1 \
    --file "$RAW_DIR/database.sql" \
    > "$LOG_DIR/restore-db.log" 2>&1 \
  && psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
    --set ON_ERROR_STOP=1 --file "$LOCAL_DIR/restore-ensure-rls-local-only.sql" \
    > "$LOG_DIR/restore-event-trigger-local.log" 2>&1 \
  && psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
    -X -A -t -q -v ON_ERROR_STOP=1 -f "$AUDIT_SQL" \
    > "$RAW_DIR/local-audit-after-restore.json" 2> "$LOG_DIR/local-audit-after-restore.log"; then
  restore_status='pass'
  if cmp -s "$RAW_DIR/source-audit-before.json" "$RAW_DIR/local-audit-after-restore.json"; then
    source_restore_match='pass_source_catalog_equals_restored_local'
  else
    source_restore_match='failed_source_local_catalog_mismatch'
  fi
else
  restore_status='failed_local_restore_or_audit'
fi

# Storage is a separate evidence gate. This initial safe workflow supports only
# the verified empty state; non-empty objects must never be represented as backed up.
if [[ "$storage_count" != '0' ]]; then
  storage_object_bytes_status='failed_nonempty_storage_export_restore_not_enabled'
fi

# Apply the current reviewed production baseline only to the restored,
# disposable Supabase Local Stack. Also install the Dashboard-only Storage
# policies locally so the production readiness gate can be exercised.
if [[ "$restore_status" == 'pass' && "$source_restore_match" == 'pass_source_catalog_equals_restored_local' \
      && "$audit_status" == 'pass_source_catalog_unchanged' \
      && "$platform_managed_data_status" == 'pass_auth_users_storage_objects_large_objects_all_zero' \
      && "$storage_object_bytes_status" == 'pass_no_storage_bytes_exist' ]]; then
  if [[ ! -s "$GITHUB_WORKSPACE/supabase/production/0001_bbk_editorial_production_baseline.sql" \
        || ! -s "$GITHUB_WORKSPACE/supabase/production/0001_storage_policies_dashboard.sql" ]]; then
    local_candidate_status='failed_production_baseline_or_storage_policy_file_missing'
  elif psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
      -v ON_ERROR_STOP=1 -f "$GITHUB_WORKSPACE/supabase/production/0001_bbk_editorial_production_baseline.sql" \
      > "$LOG_DIR/local-production-baseline.log" 2>&1 \
    && psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
      -v ON_ERROR_STOP=1 -f "$GITHUB_WORKSPACE/supabase/production/0001_storage_policies_dashboard.sql" \
      > "$LOG_DIR/local-storage-policies.log" 2>&1 \
    && psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
      -v ON_ERROR_STOP=1 -f "$GITHUB_WORKSPACE/scripts/ci/assert-bbk-production-local-postflight.sql" \
      > "$LOG_DIR/local-production-postflight.log" 2>&1; then
    local_candidate_status='pass_local_only'
  else
    local_candidate_status='failed_local_production_baseline_or_postflight'
  fi
else
  local_candidate_status='blocked_restore_audit_or_platform_managed_data_gate'
fi

# Encrypt a recovery package even if restore/postflight failed, provided that the
# backup itself succeeded. Only ciphertext + checksum + non-sensitive summary upload.
write_result
mkdir -p "$BBK_WORK_ROOT/bundle"
cp "$RAW_DIR/database.sql" "$RAW_DIR/SHA256SUMS" \
  "$RAW_DIR/source-audit-before.json" "$RAW_DIR/source-audit-after.json" "$RESULT_JSON" \
  "$BBK_WORK_ROOT/bundle/"
[[ ! -f "$RAW_DIR/local-audit-after-restore.json" ]] || cp "$RAW_DIR/local-audit-after-restore.json" "$BBK_WORK_ROOT/bundle/"
tar -czf "$ARCHIVE" -C "$BBK_WORK_ROOT/bundle" .
if age --encrypt --recipient "$BBK_BACKUP_AGE_RECIPIENT" \
    --output "$CIPHERTEXT" "$ARCHIVE" > "$LOG_DIR/age-encrypt.log" 2>&1 \
    && [[ -s "$CIPHERTEXT" ]] \
    && head -c 21 "$CIPHERTEXT" | grep -q '^age-encryption.org/v1' \
    && (cd "$OUT_DIR" && sha256sum "$(basename "$CIPHERTEXT")" > "$(basename "$CIPHERTEXT").sha256"); then
  encryption_status='pass_age_ciphertext_created_offline_decrypt_still_required'
else
  rm -f "$CIPHERTEXT" "$CIPHERTEXT.sha256"
  mark_failed encryption
  write_result
  printf 'age encryption failed; no artifact may be uploaded.\n' >&2
  exit 16
fi
write_result

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    printf '## BBK backup/restore rehearsal\n\n'
    printf '| Peringkat | Status |\n|---|---|\n'
    printf '| Backup application schemas (PostgreSQL 17.12; no SET ROLE) | %s |\n' "$backup_status"
    printf '| Auth/Storage/large-object empty-state gate | %s |\n' "$platform_managed_data_status"
    printf '| Audit metadata sumber | %s |\n' "$audit_status"
    printf '| Restore Local Stack | %s |\n' "$restore_status"
    printf '| Perbandingan katalog sumber/lokal | %s |\n' "$source_restore_match"
    printf '| Candidate remediation + 0004 pada Local sahaja | %s |\n' "$local_candidate_status"
    printf '| Byte Storage berasingan | %s |\n' "$storage_object_bytes_status"
    printf '| age encryption | %s |\n' "$encryption_status"
    printf '\nArtifact mengandungi ciphertext sahaja; pemulihan kunci dan decrypt offline masih diperlukan.\n'
  } >> "$GITHUB_STEP_SUMMARY"
fi

if [[ "$backup_status" != 'pass' || "$audit_status" != 'pass_source_catalog_unchanged' \
      || "$restore_status" != 'pass' || "$source_restore_match" != 'pass_source_catalog_equals_restored_local' \
      || "$local_candidate_status" != 'pass_local_only' \
      || "$platform_managed_data_status" != 'pass_auth_users_storage_objects_large_objects_all_zero' \
      || "$storage_object_bytes_status" != 'pass_no_storage_bytes_exist' \
      || "$encryption_status" != 'pass_age_ciphertext_created_offline_decrypt_still_required' ]]; then
  exit 20
fi
