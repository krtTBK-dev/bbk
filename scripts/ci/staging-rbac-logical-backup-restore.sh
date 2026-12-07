#!/usr/bin/env bash
# Staging-only split SQL export plus restore rehearsal in a separate Postgres 17 service.
set -Eeuo pipefail
set +x
umask 077

readonly EXPECTED_PROJECT_REF='xoilwpfffnhzemvftwxs'
readonly EXPECTED_PG_MAJOR='17'
: "${BBK_STAGING_PROJECT_REF:?BBK_STAGING_PROJECT_REF required}"
: "${BBK_STAGING_DB_PASSWORD:?BBK_STAGING_DB_PASSWORD required}"
: "${BBK_BACKUP_DIR:?BBK_BACKUP_DIR required}"
: "${BBK_SUPABASE_CLI_WORKDIR:?BBK_SUPABASE_CLI_WORKDIR required}"
: "${GITHUB_SHA:?GITHUB_SHA required}"
: "${GITHUB_RUN_ID:?GITHUB_RUN_ID required}"
[[ "$BBK_STAGING_PROJECT_REF" == "$EXPECTED_PROJECT_REF" ]] || { echo 'Wrong staging project; refusing.' >&2; exit 2; }
[[ "${BBK_STAGING_DB_PASSWORD:-}" != '' ]] || { echo 'Missing staging DB password.' >&2; exit 2; }
command -v supabase >/dev/null || { echo 'Supabase CLI is required.' >&2; exit 2; }

# Supabase direct endpoints can be IPv6-only on Free; use the project's fixed
# ap-southeast-1 Session Pooler endpoint and keep the password out of argv/URI.
readonly DB_HOST='aws-0-ap-southeast-1.pooler.supabase.com'
readonly DB_USER="postgres.${EXPECTED_PROJECT_REF}"
readonly BBK_STAGING_DATABASE_URL="postgresql://${DB_USER}@${DB_HOST}:5432/postgres?sslmode=require"
export PGPASSWORD="$BBK_STAGING_DB_PASSWORD"
readonly PG_CONTAINER="$(docker ps --filter 'ancestor=postgres:17.12' --format '{{.ID}}' | head -n 1)"
[[ -n "$PG_CONTAINER" ]] || { echo 'Isolated PostgreSQL 17.12 restore service is not running.' >&2; exit 3; }
mkdir -p "$BBK_BACKUP_DIR" "$BBK_SUPABASE_CLI_WORKDIR"
chmod 700 "$BBK_BACKUP_DIR" "$BBK_SUPABASE_CLI_WORKDIR"

# Do not retain command logs: they can contain connection diagnostics or schema details.
if ! supabase --workdir "$BBK_SUPABASE_CLI_WORKDIR" init --yes > /dev/null 2>&1; then
  echo 'Could not initialize isolated Supabase CLI configuration.' >&2; exit 4
fi

# Capture a data-consistency fingerprint and metadata from the live staging DB.
# The PostgreSQL container is used as a pinned client; only SELECT is issued remotely.
if ! docker exec -i -e PGPASSWORD="$BBK_STAGING_DB_PASSWORD" -e PGSSLMODE=require \
    -e PGOPTIONS='-c default_transaction_read_only=on' "$PG_CONTAINER" \
    psql -X -A -t -q -v ON_ERROR_STOP=1 -h "$DB_HOST" -p 5432 -U "$DB_USER" -d postgres \
    < "$GITHUB_WORKSPACE/scripts/ci/staging-editorial-fingerprint.sql" \
    > "$BBK_BACKUP_DIR/source-fingerprint.json" 2>/dev/null; then
  echo 'Could not read the staging pre-migration fingerprint; no dump was accepted.' >&2; exit 5
fi
if ! docker exec -i -e PGPASSWORD="$BBK_STAGING_DB_PASSWORD" -e PGSSLMODE=require \
    -e PGOPTIONS='-c default_transaction_read_only=on' "$PG_CONTAINER" \
    psql -X -A -t -q -v ON_ERROR_STOP=1 -h "$DB_HOST" -p 5432 -U "$DB_USER" -d postgres \
    < "$GITHUB_WORKSPACE/scripts/ci/staging-migration-history.sql" \
    > "$BBK_BACKUP_DIR/migration-history.json" 2>/dev/null; then
  echo 'Could not read the live staging migration history; no dump was accepted.' >&2; exit 5
fi
if ! python3 "$GITHUB_WORKSPACE/scripts/ci/export_staging_auth_config.py"; then
  echo 'Could not export safe Supabase Auth configuration metadata; no dump was accepted.' >&2; exit 5
fi
if ! python3 - "$BBK_BACKUP_DIR/source-fingerprint.json" "$BBK_BACKUP_DIR/migration-history.json" "$BBK_BACKUP_DIR/auth-config.json" <<'PY'
import json, pathlib, sys
p = pathlib.Path(sys.argv[1])
try:
    value = json.loads(p.read_text())
    history = json.loads(pathlib.Path(sys.argv[2]).read_text())
    auth_config = json.loads(pathlib.Path(sys.argv[3]).read_text())
except Exception:
    sys.exit(1)
if (auth_config.get('format') != 'bbk-staging-auth-config-metadata'
    or auth_config.get('format_version') != 1
    or auth_config.get('project_ref') != 'xoilwpfffnhzemvftwxs'
    or auth_config.get('secrets_included') is not False
    or auth_config.get('auth_user_rows_included') is not False):
    sys.exit(1)
if not isinstance(history, list) or any(
    not isinstance(item, dict) or not isinstance(item.get('version'), str)
    or not isinstance(item.get('name'), str) for item in history
):
    sys.exit(1)
if value.get('postgres_major') != 17:
    sys.exit(1)
expected = {
    'public.editorial_articles','public.editorial_categories','public.editorial_install_manifest',
    'public.editorial_media','public.editorial_reviews','public.editorial_role_audit',
    'public.editorial_roles','public.editorial_site_content',
    'bbk_public_projection.articles','bbk_public_projection.categories','bbk_public_projection.site_content',
}
if not expected.issubset(set(value.get('tables', {}))):
    sys.exit(1)
PY
then
  echo 'Staging backup metadata is malformed, PostgreSQL major is unsupported, or required BBK tables are missing; no artifact will be uploaded.' >&2
  exit 6
fi

python3 - "$BBK_BACKUP_DIR/source-fingerprint.json" "$BBK_BACKUP_DIR/storage-metadata.json" <<'PY'
import json, pathlib, sys
source = json.loads(pathlib.Path(sys.argv[1]).read_text())
pathlib.Path(sys.argv[2]).write_text(json.dumps(source.get('storage_bucket'),ensure_ascii=False,indent=2)+'\n')
PY

# Three distinct Supabase CLI exports, including BBK's public projection and private implementation schemas.
# SQL and CLI output remain on the protected runner; only complete verified artifacts are uploaded.
if ! supabase --workdir "$BBK_SUPABASE_CLI_WORKDIR" db dump --remote="$BBK_STAGING_DATABASE_URL" \
      --role-only --file "$BBK_BACKUP_DIR/roles.sql" >/dev/null 2>&1 \
  || ! supabase --workdir "$BBK_SUPABASE_CLI_WORKDIR" db dump --remote="$BBK_STAGING_DATABASE_URL" \
      --schema public,bbk_public_projection,bbk_internal --file "$BBK_BACKUP_DIR/schema.sql" >/dev/null 2>&1 \
  || ! supabase --workdir "$BBK_SUPABASE_CLI_WORKDIR" db dump --remote="$BBK_STAGING_DATABASE_URL" \
      --data-only --use-copy --schema public,bbk_public_projection,bbk_internal \
      --file "$BBK_BACKUP_DIR/data.sql" >/dev/null 2>&1; then
  echo 'One or more separate Supabase CLI dumps failed; details were suppressed and no artifact will be uploaded.' >&2; exit 7
fi
for file in roles.sql schema.sql data.sql; do
  [[ -s "$BBK_BACKUP_DIR/$file" ]] || { echo "Dump output missing or empty: $file" >&2; exit 8; }
done
if ! python3 "$GITHUB_WORKSPACE/scripts/ci/validate_supabase_role_dump.py" "$BBK_BACKUP_DIR/roles.sql" \
      >/dev/null 2>"$BBK_BACKUP_DIR/role-validation-errors.txt"; then
  # The validator emits only fixed, non-sensitive reason categories (never SQL lines).
  while IFS= read -r reason; do
    case "$reason" in
      'roles.sql rejected: '*) printf '::error title=roles.sql validation::%s\n' "${reason#roles.sql rejected: }" ;;
    esac
  done < "$BBK_BACKUP_DIR/role-validation-errors.txt"
  echo 'roles.sql safety validation failed; artifact and restore are blocked.' >&2
  exit 9
fi

# Restore into a separate Postgres 17 service. Supabase-managed auth/storage schemas
# are recreated as empty test stand-ins; no Auth users or object bytes are accepted.
# Provision only the standard Supabase role/schema stubs required for the isolated
# restore. The source's Auth users and Storage objects are never copied.
if ! docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres \
    < "$GITHUB_WORKSPACE/scripts/ci/staging-restore-managed-prerequisites.sql" >/dev/null 2>&1; then
  echo 'Managed auth/storage restore stand-ins could not be initialized.' >&2; exit 11
fi
if ! docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres \
    < "$BBK_BACKUP_DIR/roles.sql" >/dev/null 2>"$BBK_BACKUP_DIR/role-restore-errors.txt"; then
  sqlstate="$(sed -nE 's/^ERROR: *([0-9A-Z]{5}):.*/\1/p' "$BBK_BACKUP_DIR/role-restore-errors.txt" | head -n 1)"
  [[ "$sqlstate" =~ ^[0-9A-Z]{5}$ ]] || sqlstate='unclassified'
  if grep -Eiq '^ERROR:.*role .* does not exist' "$BBK_BACKUP_DIR/role-restore-errors.txt"; then
    managed_role="$(sed -nE 's/^ERROR: *[0-9A-Z]{5}: role \"(anon|authenticated|authenticator|dashboard_user|pgbouncer|postgres|service_role|supabase_admin|supabase_auth_admin)\" does not exist.*/\1/p' "$BBK_BACKUP_DIR/role-restore-errors.txt" | head -n 1)"
    if [[ -n "$managed_role" ]]; then restore_class="missing_managed_role:$managed_role"; else restore_class='missing_role_reference'; fi
  elif grep -Eiq '^ERROR:.*role .* already exists' "$BBK_BACKUP_DIR/role-restore-errors.txt"; then
    restore_class='duplicate_role'
  elif grep -Eiq '^ERROR:.*unrecognized configuration parameter' "$BBK_BACKUP_DIR/role-restore-errors.txt"; then
    restore_class='unknown_configuration_parameter'
  elif grep -Eiq '^ERROR:.*permission denied' "$BBK_BACKUP_DIR/role-restore-errors.txt"; then
    restore_class='permission_denied'
  else
    restore_class='other'
  fi
  printf '::error title=isolated role restore::PostgreSQL SQLSTATE %s; category=%s\n' "$sqlstate" "$restore_class"
  echo 'roles.sql restore failed in isolated PostgreSQL 17; source data was not modified.' >&2
  exit 10
fi
if ! docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres \
    < "$BBK_BACKUP_DIR/schema.sql" >/dev/null 2>"$BBK_BACKUP_DIR/schema-restore-errors.txt"; then
  sqlstate="$(sed -nE 's/^ERROR: *([0-9A-Z]{5}):.*/\1/p' "$BBK_BACKUP_DIR/schema-restore-errors.txt" | head -n 1)"
  [[ "$sqlstate" =~ ^[0-9A-Z]{5}$ ]] || sqlstate='unclassified'
  if grep -Eiq '^ERROR:.*role .* does not exist' "$BBK_BACKUP_DIR/schema-restore-errors.txt"; then restore_class='missing_role_reference'
  elif grep -Eiq '^ERROR:.*permission denied' "$BBK_BACKUP_DIR/schema-restore-errors.txt"; then restore_class='permission_denied'
  elif grep -Eiq '^ERROR:.*already exists' "$BBK_BACKUP_DIR/schema-restore-errors.txt"; then restore_class='duplicate_object'
  elif grep -Eiq '^ERROR:.*does not exist' "$BBK_BACKUP_DIR/schema-restore-errors.txt"; then restore_class='missing_dependency'
  else restore_class='other'; fi
  safe_object="$(python3 - "$BBK_BACKUP_DIR/schema-restore-errors.txt" <<'PYDIAG'
import pathlib, re, sys
text = pathlib.Path(sys.argv[1]).read_text(errors='replace')
patterns = (
    ('schema', r'\bschema\s+["\']([A-Za-z_][A-Za-z0-9_]*)["\']'),
    ('relation', r'\b(?:relation|table)\s+["\']([A-Za-z_][A-Za-z0-9_]*)["\']'),
    ('type', r'\btype\s+["\']([A-Za-z_][A-Za-z0-9_]*)["\']'),
    ('function', r'\bfunction\s+["\']([A-Za-z_][A-Za-z0-9_.]*)["\']'),
)
for kind, pattern in patterns:
    match = re.search(pattern, text, re.IGNORECASE)
    if match:
        print(f'{kind}:{match.group(1)}')
        break
else:
    print('unknown')
PYDIAG
)"
  printf '::error title=isolated schema restore::PostgreSQL SQLSTATE %s; category=%s; object=%s\n' "$sqlstate" "$restore_class" "$safe_object"
  echo 'schema.sql restore failed in isolated PostgreSQL 17; details remain runner-local.' >&2
  exit 12
fi
if ! docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres \
    < "$BBK_BACKUP_DIR/data.sql" >/dev/null 2>"$BBK_BACKUP_DIR/data-restore-errors.txt"; then
  sqlstate="$(sed -nE 's/^ERROR: *([0-9A-Z]{5}):.*/\1/p' "$BBK_BACKUP_DIR/data-restore-errors.txt" | head -n 1)"
  [[ "$sqlstate" =~ ^[0-9A-Z]{5}$ ]] || sqlstate='unclassified'
  printf '::error title=isolated data restore::PostgreSQL SQLSTATE %s\n' "$sqlstate"
  echo 'data.sql restore failed in isolated PostgreSQL 17; details remain runner-local.' >&2
  exit 13
fi

# Recreate only the recorded bucket metadata in the local managed-schema stand-in.
if ! python3 - "$BBK_BACKUP_DIR/source-fingerprint.json" "$BBK_BACKUP_DIR/storage-metadata.sql" <<'PY'
import json, pathlib, sys
source, target = map(pathlib.Path, sys.argv[1:])
bucket = json.loads(source.read_text()).get('storage_bucket')
if not isinstance(bucket, dict):
    target.write_text('-- source had no newsroom-media bucket; nothing to restore\n')
else:
    payload = json.dumps(bucket, ensure_ascii=False, separators=(',', ':')).replace("'", "''")
    target.write_text(
        "INSERT INTO storage.buckets SELECT (pg_catalog.jsonb_populate_record(NULL::storage.buckets, "
        f"'{payload}'::jsonb)).*;\n"
    )
PY
then
  echo 'Could not materialize recorded Storage bucket metadata for restore verification.' >&2; exit 14
fi
if ! docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres \
    < "$BBK_BACKUP_DIR/storage-metadata.sql" >/dev/null 2>&1; then
  echo 'Storage bucket metadata restore failed in isolated Postgres 17.' >&2; exit 15
fi
if ! docker exec -i "$PG_CONTAINER" psql -X -A -t -q -v ON_ERROR_STOP=1 -U postgres -d postgres \
    < "$GITHUB_WORKSPACE/scripts/ci/staging-editorial-fingerprint.sql" \
    > "$BBK_BACKUP_DIR/restored-fingerprint.json" 2>/dev/null; then
  echo 'Could not read the restored database fingerprint.' >&2; exit 16
fi
if ! python3 - "$BBK_BACKUP_DIR/source-fingerprint.json" "$BBK_BACKUP_DIR/restored-fingerprint.json" <<'PY'
import json, pathlib, sys
source, restored = (json.loads(pathlib.Path(p).read_text()) for p in sys.argv[1:])
# Compare only data actually carried in this partial artifact; managed rows are metadata only.
source.pop('postgres_major', None)
restored.pop('postgres_major', None)
# Auth identities, Storage object bytes, and managed policy catalogs are deliberately
# outside this partial SQL artifact. Compare only exported BBK rows and bucket metadata.
for metadata_only in ('auth_user_count', 'storage_object_count', 'storage_object_policy_count'):
    source.pop(metadata_only, None)
    restored.pop(metadata_only, None)
sys.exit(0 if source.get('tables') == restored.get('tables') and source.get('storage_bucket') == restored.get('storage_bucket') else 1)
PY
then
  echo 'Restored rows or Storage metadata differ from the live staging fingerprint.' >&2; exit 17
fi

# Keep the exact source schema lineage and hashes with the dump for audit/replay.
python3 - "$BBK_BACKUP_DIR" "$BBK_STAGING_PROJECT_REF" "$GITHUB_SHA" "$GITHUB_RUN_ID" "$GITHUB_WORKSPACE" <<'PY'
import hashlib, json, pathlib, sys, datetime
root = pathlib.Path(sys.argv[1])
project_ref, sha, run_id, workspace = sys.argv[2:]
source = json.loads((root / 'source-fingerprint.json').read_text())
files = ['roles.sql','schema.sql','data.sql','source-fingerprint.json','restored-fingerprint.json','migration-history.json','storage-metadata.json','storage-metadata.sql','auth-config.json']
history = json.loads((root / 'migration-history.json').read_text())
manifest = {
    'artifact': 'BBK Supabase logical backup',
    'format_version': 1,
    'created_at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'project_ref': project_ref,
    'source_postgres_major': source['postgres_major'],
    'github_run_id': run_id,
    'source_commit': sha,
    'migration_history': history,
    'migration_candidate': {
      'path':'supabase/staging/0004_editorial_rbac_onboarding_succession.sql',
      'sha256':hashlib.sha256((pathlib.Path(workspace) / 'supabase/staging/0004_editorial_rbac_onboarding_succession.sql').read_bytes()).hexdigest(),
    },
    'schema_sources': {
      relative:hashlib.sha256((pathlib.Path(workspace) / relative).read_bytes()).hexdigest()
      for relative in (
        'supabase/staging/0001_editorial_bootstrap.sql',
        'supabase/staging/0002_editorial_staging_bootstrap_and_recovery.sql',
        'supabase/staging/0003_mvp_public_projection.sql',
      )
    },
    'dump_parts': {
      'roles.sql':'Supabase CLI --role-only',
      'schema.sql':'Supabase CLI schema-only public,bbk_public_projection,bbk_internal',
      'data.sql':'Supabase CLI data-only public,bbk_public_projection,bbk_internal',
    },
    'restore': {'engine':'PostgreSQL 17 service container','status':'pass','exported_bbk_rows_and_bucket_metadata':'match'},
    'supabase_managed_components': {
      'auth_schema':'not dumped by CLI; restored as an empty local stand-in; source Auth rows are not included',
      'storage_schema':'not dumped by CLI; bucket metadata separately recorded/restored; Storage objects and bytes are not included regardless of source count',
      'storage_bucket_metadata': source['storage_bucket'],
      'auth_user_count': source['auth_user_count'],
      'storage_object_count': source['storage_object_count'],
      'auth_and_storage_rows_are_not_exported': True,
      'storage_object_policy_count': source['storage_object_policy_count'],
      'storage_object_bytes':'not included; object count is recorded as metadata only',
    },
    'source_fingerprint': source,
    'sha256': {f:hashlib.sha256((root/f).read_bytes()).hexdigest() for f in files},
    'limitations': [
      'Auth/provider settings and managed schema definitions are not part of the three CLI dumps.',
      'Auth user records and Storage object bytes are not included; their source counts are metadata only, not a backup precondition.',
      'This is a staging logical backup, not a physical/PITR backup.',
    ],
}
(root/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
with (root/'SHA256SUMS').open('w') as out:
    for f in files + ['manifest.json']:
        out.write(f"{hashlib.sha256((root/f).read_bytes()).hexdigest()}  {f}\n")
PY

# Final checksum and manifest guards before the artifact can be uploaded.
if ! (cd "$BBK_BACKUP_DIR" && sha256sum --check --strict SHA256SUMS >/dev/null); then
  echo 'Backup artifact checksum validation failed.' >&2; exit 18
fi
python3 - "$BBK_BACKUP_DIR/manifest.json" <<'PY'
import json, pathlib, sys
m = json.loads(pathlib.Path(sys.argv[1]).read_text())
if m.get('project_ref') != 'xoilwpfffnhzemvftwxs' or m.get('restore', {}).get('status') != 'pass':
    sys.exit(1)
PY
printf 'PASS: Supabase staging roles/schema/data SQL exports restored to isolated PostgreSQL 17; row and Storage metadata fingerprints match.\n'
