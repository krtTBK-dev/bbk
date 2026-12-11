#!/usr/bin/env bash
set -Eeuo pipefail
set +x
umask 077

: "${BBK_PROJECT_REF:?BBK_PROJECT_REF is required}"
: "${BBK_STORAGE_SUPABASE_URL:?BBK_STORAGE_SUPABASE_URL is required}"
: "${BBK_SUPABASE_ANON_KEY:?BBK_SUPABASE_ANON_KEY is required}"
: "${BBK_STORAGE_BACKUP_EMAIL:?BBK_STORAGE_BACKUP_EMAIL is required}"
: "${BBK_STORAGE_BACKUP_PASSWORD:?BBK_STORAGE_BACKUP_PASSWORD is required}"
: "${BBK_SUPABASE_DB_URL:?BBK_SUPABASE_DB_URL is required}"
: "${BBK_BACKUP_AGE_RECIPIENT:?BBK_BACKUP_AGE_RECIPIENT is required}"
: "${BBK_STORAGE_WORK_ROOT:?BBK_STORAGE_WORK_ROOT is required}"
: "${BBK_LOCAL_PROJECT_DIR:?BBK_LOCAL_PROJECT_DIR is required}"
: "${GITHUB_RUN_ID:?GITHUB_RUN_ID is required}"
: "${GITHUB_WORKSPACE:?GITHUB_WORKSPACE is required}"

readonly EXPECTED_PROJECT_REF='mplzoqudbzrevhehghbc'
readonly RAW_DIR="$BBK_STORAGE_WORK_ROOT/raw"
readonly LOCAL_DIR="$BBK_STORAGE_WORK_ROOT/local"
readonly ENCRYPTED_DIR="$BBK_STORAGE_WORK_ROOT/encrypted"
readonly RESULT_JSON="$BBK_STORAGE_WORK_ROOT/result.json"
readonly ARCHIVE="$RAW_DIR/bbk-storage-$GITHUB_RUN_ID.tar.gz"
readonly CIPHERTEXT="$ENCRYPTED_DIR/bbk-storage-$GITHUB_RUN_ID.tar.gz.age"
readonly LOCAL_ENV="$LOCAL_DIR/local-supabase.env"

inventory_status='not_started'
backup_status='not_started'
encryption_status='not_started'
restore_status='not_started'
object_count=0
total_bytes=0
ciphertext_sha256=''
local_started='false'

mkdir -p "$RAW_DIR" "$LOCAL_DIR" "$ENCRYPTED_DIR"
chmod 700 "$BBK_STORAGE_WORK_ROOT" "$RAW_DIR" "$LOCAL_DIR" "$ENCRYPTED_DIR"

write_result() {
  python3 - "$RESULT_JSON" "$BBK_PROJECT_REF" "$GITHUB_RUN_ID" \
    "$inventory_status" "$backup_status" "$encryption_status" "$restore_status" \
    "$object_count" "$total_bytes" "$ciphertext_sha256" <<'PY'
import json, pathlib, sys
path, project_ref, run_id, inventory, backup, encryption, restore, count, size, digest = sys.argv[1:]
result = {
    "format": "bbk-storage-backup-workflow-result-v1",
    "project_ref": project_ref,
    "github_run_id": run_id,
    "statuses": {
        "read_only_database_inventory": inventory,
        "storage_object_backup": backup,
        "age_encryption": encryption,
        "isolated_local_restore": restore,
    },
    "object_count": int(count),
    "total_bytes": int(size),
    "ciphertext_sha256": digest or None,
    "scope": "Current newsroom-media object bytes and listed metadata only; no production writes, no Auth/DB/Storage policy changes, and no deployment.",
    "limitations": [
        "This workflow does not back up database tables, Auth users, bucket policy configuration, DNS, Cloudflare configuration or historical Storage object versions.",
        "The restore target is a disposable local Supabase stack; production restore is explicitly refused by the restore utility.",
        "The encrypted artifact still requires offline SHA-256 verification, decryption by the separately held age identity, and independent retention outside GitHub Actions.",
    ],
}
pathlib.Path(path).write_text(json.dumps(result, indent=2) + "\n")
PY
  chmod 600 "$RESULT_JSON"
}

cleanup() {
  local status=$?
  set +e
  if [[ -d "$BBK_LOCAL_PROJECT_DIR/supabase" ]]; then
    npx supabase --workdir "$BBK_LOCAL_PROJECT_DIR" stop --no-backup > "$LOCAL_DIR/stop.log" 2>&1
  fi
  rm -rf "$RAW_DIR" "$LOCAL_DIR" "$BBK_LOCAL_PROJECT_DIR"
  write_result
  exit "$status"
}
trap cleanup EXIT

[[ "$BBK_PROJECT_REF" == "$EXPECTED_PROJECT_REF" ]] || {
  printf 'Refusing: project ref does not match fixed BBK production.\n' >&2
  exit 2
}
[[ "$BBK_STORAGE_SUPABASE_URL" == "https://$EXPECTED_PROJECT_REF.supabase.co" ]] || {
  printf 'Refusing: Storage API URL does not match fixed BBK production.\n' >&2
  exit 2
}
[[ "$BBK_BACKUP_AGE_RECIPIENT" =~ ^age1[0-9a-z]+$ ]] || {
  printf 'Refusing: public age recipient is missing or malformed.\n' >&2
  exit 2
}

# Accept only the fixed BBK Session Pooler URI and role.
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
  printf 'Refusing: database URI is not the BBK read-only Session Pooler role. URI was not displayed.\n' >&2
  exit 3
fi

python3 - "$LOCAL_DIR/remote.pgpass" "$LOCAL_DIR/remote.pg.env" <<'PY'
import os, pathlib, shlex, sys
from urllib.parse import urlsplit, unquote, parse_qs
u = urlsplit(os.environ['BBK_SUPABASE_DB_URL'])
def esc(v):
    return v.replace('\\', '\\\\').replace(':', '\\:')
line = ':'.join(esc(v) for v in [
    u.hostname or '', str(u.port or 5432), unquote((u.path or '/postgres').lstrip('/')),
    unquote(u.username or ''), unquote(u.password or '')
])
path = pathlib.Path(sys.argv[1]); path.write_text(line + '\n'); path.chmod(0o600)
values = {
    'PGHOST': u.hostname or '',
    'PGPORT': str(u.port or 5432),
    'PGUSER': unquote(u.username or ''),
    'PGDATABASE': unquote((u.path or '/postgres').lstrip('/')),
    'PGSSLMODE': parse_qs(u.query).get('sslmode', ['require'])[0],
}
env = pathlib.Path(sys.argv[2])
env.write_text('\n'.join(f'{k}={shlex.quote(v)}' for k,v in values.items()) + '\n')
env.chmod(0o600)
PY
set -a
source "$LOCAL_DIR/remote.pg.env"
set +a
export PGPASSFILE="$LOCAL_DIR/remote.pgpass"
export PGOPTIONS='-c default_transaction_read_only=on'

psql --no-password -X -q -v ON_ERROR_STOP=1 \
  --file "$GITHUB_WORKSPACE/scripts/ci/assert-bbk-backup-reader.sql" >/dev/null 2>"$LOCAL_DIR/reader-guard.log" || {
    printf 'Read-only backup principal guard failed; raw PostgreSQL output suppressed.\n' >&2
    exit 4
  }

baseline_marker_count="$(psql --no-password -X -A -t -q -v ON_ERROR_STOP=1 \
  -c "SELECT pg_catalog.count(*) FROM public.editorial_install_manifest WHERE id='bbk_editorial_production_baseline'")"
[[ "$baseline_marker_count" == '1' ]] || {
  printf 'Refusing: production application baseline marker is absent or duplicated.\n' >&2
  exit 4
}
# Do not inspect or access storage.* directly as the backup reader. The
# PostgreSQL-owned SECURITY DEFINER probe returns only true/false and delegates
# to the baseline's exact five-policy manifest check. Any extra/missing/broadened
# policy stops the backup before the list-only JWT is used.
storage_policy_ready="$(psql --no-password -X -A -t -q -v ON_ERROR_STOP=1 \
  -c "SELECT bbk_internal.bbk_backup_storage_policy_ready()")"
[[ "$storage_policy_ready" == 't' ]] || {
  printf 'Refusing: the exact five-policy Storage set is not ready; extra, missing or altered policies may grant broader access.\n' >&2
  exit 4
}

# The SECURITY DEFINER helper returns exact counts only; this role has no
# direct USAGE/SELECT on Supabase-managed auth or storage schemas.
if ! psql --no-password -X -A -t -q -v ON_ERROR_STOP=1 \
    -c "SELECT row_to_json(i)::text FROM bbk_internal.bbk_backup_platform_inventory() AS i" \
    > "$LOCAL_DIR/platform-inventory.json" 2>"$LOCAL_DIR/platform-inventory.log"; then
  printf 'Protected platform inventory query failed; raw database output suppressed.\n' >&2
  exit 5
fi

if ! python3 - "$LOCAL_DIR/platform-inventory.json" "$GITHUB_ENV" <<'PY'
import json, pathlib, sys
raw = pathlib.Path(sys.argv[1]).read_text().strip().splitlines()
if len(raw) != 1:
    raise SystemExit(1)
value = json.loads(raw[0])
if int(value.get('storage_bucket_count', -1)) != 1:
    raise SystemExit(2)
count = int(value.get('storage_object_count', -1))
if count < 0:
    raise SystemExit(3)
if int(value.get('large_object_count', -1)) != 0:
    raise SystemExit(4)
if int(value.get('auth_user_count', -1)) < 0:
    raise SystemExit(5)
with pathlib.Path(sys.argv[2]).open('a') as output:
    output.write(f"BBK_STORAGE_EXPECTED_OBJECT_COUNT={count}\n")
PY
then
  printf 'Production inventory did not show one Storage bucket, valid object count and zero PostgreSQL large objects. No media backup started.\n' >&2
  exit 6
fi
object_count="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["storage_object_count"])' "$LOCAL_DIR/platform-inventory.json")"
inventory_status='pass_read_only_count_only_platform_inventory'

export BBK_STORAGE_TARGET='production'
export BBK_STORAGE_PROJECT_REF="$BBK_PROJECT_REF"
export BBK_STORAGE_SUPABASE_URL="$BBK_STORAGE_SUPABASE_URL"
export BBK_STORAGE_SUPABASE_ANON_KEY="$BBK_SUPABASE_ANON_KEY"
export BBK_STORAGE_BACKUP_EMAIL="$BBK_STORAGE_BACKUP_EMAIL"
export BBK_STORAGE_BACKUP_PASSWORD="$BBK_STORAGE_BACKUP_PASSWORD"
export BBK_STORAGE_OUTPUT_DIR="$RAW_DIR/snapshot"
export BBK_STORAGE_EXPECTED_OBJECT_COUNT="$object_count"
export BBK_STORAGE_MAX_TOTAL_BYTES=5368709120

if ! node "$GITHUB_WORKSPACE/scripts/ci/backup-bbk-storage-objects.mjs" \
    > "$LOCAL_DIR/storage-backup.log" 2>&1; then
  grep -E 'Error:|PASS:' "$LOCAL_DIR/storage-backup.log" | tail -n 30 >&2 || true
  printf 'Read-only newsroom-media backup failed or source object inventory changed.\n' >&2
  backup_status='failed'
  exit 7
fi
manifest="$RAW_DIR/snapshot/manifest.json"
object_count="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["object_count"])' "$manifest")"
total_bytes="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["total_bytes"])' "$manifest")"
backup_status='pass_current_media_bytes_and_metadata'

tar -czf "$ARCHIVE" -C "$RAW_DIR/snapshot" .
if ! age --encrypt --recipient "$BBK_BACKUP_AGE_RECIPIENT" \
    --output "$CIPHERTEXT" "$ARCHIVE" > "$LOCAL_DIR/age-encrypt.log" 2>&1 \
    || [[ ! -s "$CIPHERTEXT" ]] \
    || ! head -c 21 "$CIPHERTEXT" | grep -q '^age-encryption.org/v1'; then
  rm -f "$CIPHERTEXT" "$CIPHERTEXT.sha256"
  printf 'Media backup age encryption failed; ciphertext was not accepted.\n' >&2
  encryption_status='failed'
  exit 8
fi
(cd "$ENCRYPTED_DIR" && sha256sum "$(basename "$CIPHERTEXT")" > "$(basename "$CIPHERTEXT").sha256")
ciphertext_sha256="$(sha256sum "$CIPHERTEXT" | awk '{print $1}')"
encryption_status='pass_ciphertext_created_offline_decrypt_still_required'

# Start disposable Supabase Local and restore there only.
npx supabase --workdir "$BBK_LOCAL_PROJECT_DIR" init > "$LOCAL_DIR/init.log" 2>&1
npx supabase --workdir "$BBK_LOCAL_PROJECT_DIR" start > "$LOCAL_DIR/start.log" 2>&1 || {
  printf 'Disposable local Supabase stack failed to start.\n' >&2
  exit 9
}
local_started='true'
npx supabase --workdir "$BBK_LOCAL_PROJECT_DIR" status -o env > "$LOCAL_ENV" 2>/dev/null || {
  printf 'Unable to read local Supabase environment.\n' >&2
  exit 10
}
chmod 600 "$LOCAL_ENV"
set -a
source "$LOCAL_ENV"
set +a
export BBK_LOCAL_SUPABASE_URL="${API_URL:-}"
export BBK_LOCAL_SUPABASE_SERVICE_ROLE_KEY="${SERVICE_ROLE_KEY:-}"
node "$GITHUB_WORKSPACE/scripts/ci/prepare-local-bbk-storage-restore-target.mjs" \
  > "$LOCAL_DIR/prepare-target.log" 2>&1 || {
    printf 'Local restore target preparation failed.\n' >&2
    exit 11
  }

export BBK_STORAGE_RESTORE_TARGET='local'
export BBK_STORAGE_RESTORE_SUPABASE_URL="$BBK_LOCAL_SUPABASE_URL"
export BBK_STORAGE_RESTORE_SERVICE_ROLE_KEY="$BBK_LOCAL_SUPABASE_SERVICE_ROLE_KEY"
export BBK_STORAGE_RECOVERY_PROJECT_REF=''
export BBK_STORAGE_MANIFEST="$manifest"
if ! node "$GITHUB_WORKSPACE/scripts/ci/restore-bbk-storage-objects.mjs" \
    > "$LOCAL_DIR/storage-restore.log" 2>&1; then
  grep -E 'Error:|PASS:' "$LOCAL_DIR/storage-restore.log" | tail -n 30 >&2 || true
  printf 'Media backup did not restore cleanly to the disposable local target.\n' >&2
  restore_status='failed_local_restore'
  exit 12
fi
restore_status='pass_local_restore_all_object_hashes_verified'
write_result

printf 'PASS: production Storage backup used the dedicated list-only JWT and read-only database inventory.\n'
printf 'PASS: %s object(s), %s bytes captured and age-encrypted.\n' "$object_count" "$total_bytes"
printf 'PASS: every object was restored into a disposable local Supabase bucket and SHA-256 verified.\n'
printf 'LIMIT: encrypted artifact still requires offline decrypt and independent retention; historical versions and DB/Auth state are not included.\n'
