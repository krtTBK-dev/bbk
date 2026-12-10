#!/usr/bin/env bash
# Controlled native-PostgreSQL forensic race for the Assistant invitation slot.
# Disposable loopback DB only; no staging/production and no email provider.
set -Eeuo pipefail
: "${BBK_RBAC_TEST_DATABASE_URL:?Set a disposable loopback PostgreSQL URL}"
command -v psql >/dev/null || { echo 'BLOCKED: psql is not installed' >&2; exit 2; }
python3 - "$BBK_RBAC_TEST_DATABASE_URL" <<'PY'
import sys
from urllib.parse import urlparse
u = urlparse(sys.argv[1])
if u.scheme not in ('postgres', 'postgresql') or u.hostname not in ('localhost', '127.0.0.1', '::1'):
    raise SystemExit('REFUSED: only a loopback disposable PostgreSQL URL is allowed')
PY
psqlx() { psql "$BBK_RBAC_TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 -A -t "$@"; }

function_sig='public.bbk_invite_assistant_chief(text)'
preflight="$(psqlx -c "SELECT (to_regprocedure('${function_sig}') IS NOT NULL AND to_regclass('public.editorial_invitations') IS NOT NULL AND to_regclass('public.editorial_roles') IS NOT NULL)::text")"
[[ "$preflight" == true ]] || { echo 'BLOCKED: required draft 0003 objects are missing' >&2; exit 2; }
empty="$(psqlx -c "SELECT ((SELECT count(*) FROM public.editorial_roles)=0 AND (SELECT count(*) FROM public.editorial_invitations)=0 AND (SELECT count(*) FROM auth.users)=0)::text")"
[[ "$empty" == true ]] || { echo 'REFUSED: forensic helper requires a fresh empty disposable database' >&2; exit 2; }

run="$(python3 -c 'import secrets; print(secrets.token_hex(5))')"
chief="$(cat /proc/sys/kernel/random/uuid)"
chief_email="forensic-chief-${run}@bbk-rbac-test.invalid"
seeded=0
cleanup() {
  if [[ "$seeded" == 1 ]]; then
    psqlx >/dev/null 2>&1 <<SQL || true
BEGIN;
DELETE FROM public.editorial_auth_outbox WHERE invitation_id IN (SELECT id FROM public.editorial_invitations WHERE email LIKE 'assistant-forensic-${run}-%') OR user_id='${chief}';
DELETE FROM public.editorial_role_audit WHERE actor_user_id='${chief}' OR invitation_id IN (SELECT id FROM public.editorial_invitations WHERE email LIKE 'assistant-forensic-${run}-%');
DELETE FROM public.editorial_invitations WHERE email LIKE 'assistant-forensic-${run}-%';
DELETE FROM public.editorial_roles WHERE user_id='${chief}';
DELETE FROM auth.users WHERE id='${chief}';
COMMIT;
SQL
  fi
}
trap cleanup EXIT

psqlx >/dev/null <<SQL
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('${chief}','${chief_email}',now());
INSERT INTO public.editorial_roles(user_id,role,status) VALUES ('${chief}','chief_editor','active');
COMMIT;
SQL
seeded=1

echo '=== Assistant invitation forensic database/catalog evidence ==='
echo 'EVIDENCE MIGRATION FILE SHA256:'
sha256sum supabase/staging/0003_editorial_rbac_onboarding_succession_DRAFT.sql
psqlx -c "SELECT 'DATABASE_META|'||current_database()||'|'||current_schema()||'|'||current_setting('server_version_num')||'|'||md5(pg_get_functiondef('${function_sig}'::regprocedure))"
echo 'EVIDENCE FUNCTION DEFINITION: pg_get_functiondef'
psqlx -c "SELECT pg_get_functiondef('${function_sig}'::regprocedure)"
echo 'EVIDENCE INVITATION INDEXES: pg_indexes'
psqlx -c "SELECT indexname||'|'||indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='editorial_invitations' ORDER BY indexname"
echo 'EVIDENCE STATUS COLUMN DEFAULT/NULLABILITY'
psqlx -c "SELECT 'STATUS_COLUMN|'||column_name||'|'||COALESCE(column_default,'NULL')||'|'||is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='editorial_invitations' AND column_name='status'"
echo 'EVIDENCE STATUS TABLE CONSTRAINTS'
psqlx -c "SELECT 'CONSTRAINT|'||conname||'|'||pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.editorial_invitations'::regclass ORDER BY conname"
echo 'EVIDENCE STATUS ENUM/CHECK DEPENDENCIES'
psqlx -c "SELECT 'STATUS_CHECK|'||pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.editorial_invitations'::regclass AND pg_get_constraintdef(oid) ILIKE '%status%'"

assistant_rows() {
  local phase="$1"
  psqlx -c "SELECT 'EVIDENCE SQL:${phase}:count='||(SELECT count(*) FROM public.editorial_invitations WHERE target_role='assistant_chief_editor')"
  psqlx -c "SELECT 'ASSISTANT_ROW|'||id||'|'||email||'|'||target_role||'|'||status||'|'||created_at::text||'|'||COALESCE(accepted_at::text,'NULL') FROM public.editorial_invitations WHERE target_role='assistant_chief_editor' ORDER BY created_at,id"
}

for attempt in 1 2 3; do
  email1="assistant-forensic-${run}-${attempt}-a@bbk-rbac-test.invalid"
  email2="assistant-forensic-${run}-${attempt}-b@bbk-rbac-test.invalid"
  app1="bbk_asst_${run}_${attempt}_winner"
  app2="bbk_asst_${run}_${attempt}_contender"
  dir="$(mktemp -d)"
  before_count="$(psqlx -c "SELECT count(*) FROM public.editorial_invitations WHERE target_role='assistant_chief_editor'")"
  echo "=== Controlled Assistant race attempt ${attempt} ==="
  echo "ATTEMPT_META|${attempt}|baseline_count=${before_count}|emails=${email1},${email2}"
  assistant_rows "attempt_${attempt}_before"

  (
    set +e
    psql "$BBK_RBAC_TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 -A -t >"$dir/winner.log" 2>&1 <<SQL
\set VERBOSITY verbose
SET application_name='${app1}';
SELECT 'SESSION_META|winner|'||pg_backend_pid()||'|'||current_database()||'|'||current_schema()||'|'||current_setting('server_version_num')||'|'||md5(pg_get_functiondef('${function_sig}'::regprocedure));
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','${chief}',true);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"${chief}","email":"${chief_email}"}',true);
SELECT public.bbk_invite_assistant_chief('${email1}') AS rpc_invitation_id \gset
\echo RPC_RESULT_ID=:rpc_invitation_id
SELECT pg_sleep(8);
COMMIT;
\echo TRANSACTION_RESULT=COMMIT
SQL
    rc=$?
    if [[ "$rc" -ne 0 ]]; then echo "TRANSACTION_RESULT=ROLLBACK|PSQL_EXIT=${rc}" >>"$dir/winner.log"; fi
    exit "$rc"
  ) &
  winner_pid=$!

  lock_held=false
  for _ in $(seq 1 120); do
    lock_held="$(psqlx -c "SELECT EXISTS (SELECT 1 FROM pg_locks l JOIN pg_stat_activity a USING(pid) WHERE a.application_name='${app1}' AND l.locktype='advisory' AND l.classid=1111640144::oid AND l.objid=10::oid AND l.granted)::text")"
    [[ "$lock_held" == true ]] && break
    kill -0 "$winner_pid" 2>/dev/null || break
    sleep 0.05
  done
  [[ "$lock_held" == true ]] || { cat "$dir/winner.log"; echo "FAIL: winner did not hold expected transaction advisory lock" >&2; wait "$winner_pid" || true; rm -rf "$dir"; exit 1; }
  psqlx -c "SELECT 'LOCK_HOLDER|'||a.pid||'|'||a.application_name||'|'||l.classid||'|'||l.objid||'|'||l.mode||'|'||l.granted FROM pg_locks l JOIN pg_stat_activity a USING(pid) WHERE a.application_name='${app1}' AND l.locktype='advisory' AND l.classid=1111640144::oid AND l.objid=10::oid"

  (
    set +e
    psql "$BBK_RBAC_TEST_DATABASE_URL" -X -v ON_ERROR_STOP=0 -A -t >"$dir/contender.log" 2>&1 <<SQL
\set VERBOSITY verbose
SET application_name='${app2}';
SELECT 'SESSION_META|contender|'||pg_backend_pid()||'|'||current_database()||'|'||current_schema()||'|'||current_setting('server_version_num')||'|'||md5(pg_get_functiondef('${function_sig}'::regprocedure));
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','${chief}',true);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"${chief}","email":"${chief_email}"}',true);
SELECT public.bbk_invite_assistant_chief('${email2}') AS rpc_invitation_id \gset
\if :ERROR
\echo RPC_SQLSTATE=:LAST_ERROR_SQLSTATE
ROLLBACK;
\echo TRANSACTION_RESULT=ROLLBACK
\else
\echo RPC_RESULT_ID=:rpc_invitation_id
COMMIT;
\echo TRANSACTION_RESULT=COMMIT
\endif
SQL
    rc=$?
    if [[ "$rc" -ne 0 ]]; then echo "PSQL_PROCESS_EXIT=${rc}" >>"$dir/contender.log"; fi
    exit "$rc"
  ) &
  contender_pid=$!

  waiting=false
  for _ in $(seq 1 140); do
    waiting="$(psqlx -c "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name='${app2}' AND wait_event_type='Lock' AND wait_event='advisory')::text")"
    [[ "$waiting" == true ]] && break
    kill -0 "$contender_pid" 2>/dev/null || break
    sleep 0.05
  done
  echo "EVIDENCE SQL: contender_waiting_on_advisory_lock=${waiting}"
  psqlx -c "SELECT 'LOCK_WAITER|'||pid||'|'||application_name||'|'||wait_event_type||'|'||wait_event FROM pg_stat_activity WHERE application_name='${app2}'"

  winner_rc=0 contender_rc=0
  wait "$winner_pid" || winner_rc=$?
  wait "$contender_pid" || contender_rc=$?
  echo '=== Complete winner connection transcript ==='
  cat "$dir/winner.log"
  echo '=== Complete contender connection transcript ==='
  cat "$dir/contender.log"

  winner_id="$(sed -n 's/^RPC_RESULT_ID=//p' "$dir/winner.log" | head -n1)"
  contender_id="$(sed -n 's/^RPC_RESULT_ID=//p' "$dir/contender.log" | head -n1)"
  loser_sqlstate="$(sed -n 's/^RPC_SQLSTATE=//p' "$dir/contender.log" | head -n1)"
  winner_meta="$(grep '^SESSION_META|' "$dir/winner.log" | cut -d'|' -f4-7 | head -n1)"
  contender_meta="$(grep '^SESSION_META|' "$dir/contender.log" | cut -d'|' -f4-7 | head -n1)"
  after_count="$(psqlx -c "SELECT count(*) FROM public.editorial_invitations WHERE target_role='assistant_chief_editor'")"
  winner_tx="$(grep '^TRANSACTION_RESULT=' "$dir/winner.log" | tail -n1 || true)"
  contender_tx="$(grep '^TRANSACTION_RESULT=' "$dir/contender.log" | tail -n1 || true)"
  if [[ "$winner_id" =~ ^[0-9a-fA-F-]{36}$ ]]; then
    settled_rows="$(psqlx -c "SELECT (SELECT count(*) FROM public.editorial_invitations WHERE id='${winner_id}' AND email='${email1}' AND target_role='assistant_chief_editor' AND status='pending')||'|'||(SELECT count(*) FROM public.editorial_invitations WHERE email='${email2}')")"
  else
    settled_rows='0|unknown'
  fi
  echo "EVIDENCE RESULT|attempt=${attempt}|winner_exit=${winner_rc}|winner_rpc_id=${winner_id:-NONE}|winner_tx=${winner_tx:-MISSING}|contender_exit=${contender_rc}|contender_rpc_id=${contender_id:-NONE}|contender_sqlstate=${loser_sqlstate:-NONE}|contender_tx=${contender_tx:-MISSING}"
  echo "EVIDENCE SAME_DB_SCHEMA_VERSION_FUNCTION_HASH|$([[ -n "$winner_meta" && "$winner_meta" == "$contender_meta" ]] && echo true || echo false)|winner=<$winner_meta>|contender=<$contender_meta>"
  echo "EVIDENCE COUNT_DELTA|before=${before_count}|after=${after_count}|winner_row_and_loser_rows=${settled_rows}"
  assistant_rows "attempt_${attempt}_after"

  [[ "$waiting" == true && "$winner_rc" -eq 0 && "$winner_tx" == 'TRANSACTION_RESULT=COMMIT' && "$contender_rc" -eq 0 && "$contender_tx" == 'TRANSACTION_RESULT=ROLLBACK' && "$loser_sqlstate" == 55000 && "$winner_id" =~ ^[0-9a-fA-F-]{36}$ && -z "$contender_id" && "$winner_meta" == "$contender_meta" && "$after_count" -eq $((before_count+1)) && "$settled_rows" == '1|0' ]] || {
    echo "FAIL: forensic attempt ${attempt}; required one commit, one blocked 55000 rollback, identical DB/schema/code metadata, and count +1" >&2
    rm -rf "$dir"
    exit 1
  }
  psqlx -c "UPDATE public.editorial_invitations SET status='cancelled' WHERE id='${winner_id}' AND status='pending'"
  echo "PASS: forensic attempt ${attempt} proves one Assistant reservation commit and one advisory-lock-serialized rejection"
  rm -rf "$dir"
done

echo 'PASS: all three controlled Assistant invitation races passed on one fresh disposable native PostgreSQL database'
