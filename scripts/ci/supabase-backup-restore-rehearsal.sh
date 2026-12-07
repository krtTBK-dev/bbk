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
readonly EXPECTED_RLS_SOURCE_MD5='c44fb229ea8a6b0afd04a0a33261c16c'
readonly EXPECTED_0004_SHA256='3a522621bc6713473cc8084d94f9a5742b16db104b11cb7fd1a52bd8ea792343'
readonly EXPECTED_RLS_FIX_SHA256='63243cbcf2cda933ea08800d3e2a14a6d8d73472a6008d17fbafec095a25f493'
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
storage_object_bytes_status='not_started'
encryption_status='not_started'

write_result() {
  python3 - "$RESULT_JSON" "$BBK_PROJECT_REF" "$GITHUB_RUN_ID" \
    "$backup_status" "$audit_status" "$restore_status" \
    "$source_restore_match" "$local_candidate_status" \
    "$storage_object_bytes_status" "$encryption_status" <<'PY'
import json, pathlib, sys
path, ref, run_id, *statuses = sys.argv[1:]
keys = [
    'database_backup_roles_schema_data', 'source_catalog_audit', 'local_stack_restore',
    'source_to_local_catalog_match', 'local_only_candidate_migrations_and_postflight',
    'storage_object_bytes_separate_path', 'age_encryption',
]
result = {
    'project_ref': ref,
    'github_run_id': run_id,
    'statuses': dict(zip(keys, statuses, strict=True)),
    'scope': 'Database logical dump and disposable-local-stack rehearsal only; no production writes, migration, import, Auth/Storage write, or deployment.',
    'limitations': [
        'Supabase CLI excludes managed schemas and event triggers from its schema dump; the reviewed ensure_rls trigger fixture is recreated locally after its source fingerprint is checked.',
        'The data-only dump may include auth.users and Storage database metadata; treat all dump contents as highly sensitive. Auth provider/configuration, project secrets and Storage object bytes are not included.',
        'Non-empty Storage objects fail closed; this prepared workflow has no object-byte export/restore implementation.',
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

# Defense in depth: pin all libpq clients to read-only transactions, and reject
# a credential whose database role can write, create objects, own app objects,
# or inherit a privileged role. No automatic privilege escalation is attempted.
export PGOPTIONS='-c default_transaction_read_only=on'
cat > "$LOCAL_DIR/readonly-role-guard.sql" <<'SQL'
DO $readonly_guard$
DECLARE
  r pg_catalog.pg_roles%ROWTYPE;
BEGIN
  SELECT * INTO STRICT r FROM pg_catalog.pg_roles WHERE rolname = current_user;
  IF current_user <> 'bbk_backup_reader'
     OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
     OR pg_catalog.has_database_privilege(current_user, current_database(), 'CREATE')
     OR pg_catalog.pg_has_role(current_user, 'postgres', 'MEMBER')
     OR pg_catalog.pg_has_role(current_user, 'service_role', 'MEMBER')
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
     ) THEN
    RAISE EXCEPTION 'BBK backup login is not strictly read-only; stop without elevating privileges';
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
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S','f')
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
    WHERE n.nspname = 'public' AND p.prokind IN ('f','p')
  ), '[]'::jsonb),
  'public_policies', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'schema', p.schemaname, 'table', p.tablename, 'name', p.policyname,
      'permissive', p.permissive, 'roles', to_jsonb(p.roles), 'command', p.cmd,
      'using', p.qual, 'check', p.with_check
    ) ORDER BY p.schemaname, p.tablename, p.policyname)
    FROM pg_catalog.pg_policies AS p WHERE p.schemaname = 'public'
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
  'storage_object_count', (SELECT count(*) FROM storage.objects)
)::text;
SQL

# Source preflight: only catalog definitions and Storage object count; no rows
# from application tables or auth.users are queried by this audit.
if ! psql "$BBK_SUPABASE_DB_URL" -X -A -t -q -v ON_ERROR_STOP=1 \
    -f "$AUDIT_SQL" > "$RAW_DIR/source-audit-before.json" 2> "$LOG_DIR/source-audit-before.log"; then
  mark_failed audit
  write_result
  printf 'Source metadata preflight failed; raw database error was suppressed.\n' >&2
  exit 10
fi

# This is a reviewed fingerprint, not a general production drift reconciler.
if ! python3 - "$RAW_DIR/source-audit-before.json" "$EXPECTED_RLS_SOURCE_MD5" <<'PY'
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
    and triggers[0]['function_body_md5'] == sys.argv[2]
)
sys.exit(0 if valid else 1)
PY
then
  mark_failed audit
  write_result
  printf 'Source ensure_rls fingerprint differs from reviewed baseline; no SQL was changed.\n' >&2
  exit 11
fi

storage_count="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["storage_object_count"])' "$RAW_DIR/source-audit-before.json")"
if [[ "$storage_count" == '0' ]]; then
  storage_object_bytes_status='pass_empty_zero_object_bytes_to_copy'
else
  storage_object_bytes_status='failed_nonempty_storage_export_restore_not_enabled'
fi

# Three separate Supabase CLI dumps. Logs (which can include connection details)
# are confined to the ephemeral runner and never become artifacts or summaries.
if ! supabase --workdir "$BBK_LOCAL_PROJECT_DIR" db dump --remote="$BBK_SUPABASE_DB_URL" \
    --role-only --file "$RAW_DIR/roles.sql" > "$LOG_DIR/dump-roles.log" 2>&1 \
  || ! supabase --workdir "$BBK_LOCAL_PROJECT_DIR" db dump --remote="$BBK_SUPABASE_DB_URL" \
    --file "$RAW_DIR/schema.sql" > "$LOG_DIR/dump-schema.log" 2>&1 \
  || ! supabase --workdir "$BBK_LOCAL_PROJECT_DIR" db dump --remote="$BBK_SUPABASE_DB_URL" \
    --data-only --use-copy --exclude storage.buckets_vectors \
    --exclude storage.vector_indexes --file "$RAW_DIR/data.sql" > "$LOG_DIR/dump-data.log" 2>&1; then
  mark_failed backup
  write_result
  printf 'One or more DB dump commands failed; CLI output was suppressed.\n' >&2
  exit 12
fi
for dump in roles.sql schema.sql data.sql; do
  [[ -s "$RAW_DIR/$dump" ]] || {
    mark_failed backup; write_result
    printf 'A database dump output is missing or empty.\n' >&2
    exit 13
  }
done
(cd "$RAW_DIR" && sha256sum roles.sql schema.sql data.sql > SHA256SUMS)
backup_status='pass'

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

# Restore only into Supabase Local Stack. Supabase CLI deliberately strips event
# triggers, so reconstruct the audited known event trigger locally from the
# immutable source profile; never execute this DDL on the remote DB.
printf '%s\n' \
  'CREATE EVENT TRIGGER ensure_rls ON ddl_command_end' \
  "WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')" \
  'EXECUTE FUNCTION public.rls_auto_enable();' > "$LOCAL_DIR/restore-ensure-rls-local-only.sql"
printf '127.0.0.1:54322:postgres:postgres:postgres\n' > "$LOCAL_PGPASS"
chmod 600 "$LOCAL_PGPASS"
export PGPASSFILE="$LOCAL_PGPASS"
if psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
    --single-transaction --set ON_ERROR_STOP=1 \
    --file "$RAW_DIR/roles.sql" --file "$RAW_DIR/schema.sql" \
    --command 'SET session_replication_role = replica' --file "$RAW_DIR/data.sql" \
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

# Apply reviewed candidate SQL only to the restored, disposable local stack.
if [[ "$restore_status" == 'pass' && "$source_restore_match" == 'pass_source_catalog_equals_restored_local' \
      && "$audit_status" == 'pass_source_catalog_unchanged' \
      && "$storage_object_bytes_status" == 'pass_empty_zero_object_bytes_to_copy' ]]; then
  if ! (cd "$GITHUB_WORKSPACE" && {
    printf '%s  %s\n' "$EXPECTED_RLS_FIX_SHA256" 'supabase/candidates/rls_auto_enable_fail_closed.sql'
    printf '%s  %s\n' "$EXPECTED_0004_SHA256" 'supabase/candidates/0004_editorial_baseline_hardened.sql'
  } | sha256sum --check --status); then
    local_candidate_status='failed_candidate_hash_mismatch'
  elif psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
      -v ON_ERROR_STOP=1 -f "$GITHUB_WORKSPACE/supabase/candidates/rls_auto_enable_fail_closed.sql" \
      > "$LOG_DIR/local-rls-remediation.log" 2>&1 \
    && psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
      -v ON_ERROR_STOP=1 -f "$GITHUB_WORKSPACE/supabase/candidates/0004_editorial_baseline_hardened.sql" \
      > "$LOG_DIR/local-0004-migration.log" 2>&1 \
    && psql --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
      -v ON_ERROR_STOP=1 -f "$GITHUB_WORKSPACE/scripts/ci/assert-bbk-local-postflight.sql" \
      > "$LOG_DIR/local-postflight.log" 2>&1; then
    local_candidate_status='pass_local_only'
  else
    local_candidate_status='failed_local_candidate_or_postflight'
  fi
else
  local_candidate_status='blocked_restore_audit_or_storage_gate'
fi

# Encrypt a recovery package even if restore/postflight failed, provided that the
# backup itself succeeded. Only ciphertext + checksum + non-sensitive summary upload.
write_result
mkdir -p "$BBK_WORK_ROOT/bundle"
cp "$RAW_DIR/roles.sql" "$RAW_DIR/schema.sql" "$RAW_DIR/data.sql" "$RAW_DIR/SHA256SUMS" \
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
    printf '| Backup DB (roles/schema/data) | %s |\n' "$backup_status"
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
      || "$storage_object_bytes_status" != 'pass_empty_zero_object_bytes_to_copy' \
      || "$encryption_status" != 'pass_age_ciphertext_created_offline_decrypt_still_required' ]]; then
  exit 20
fi
