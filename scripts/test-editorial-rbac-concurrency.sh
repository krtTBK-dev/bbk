#!/usr/bin/env bash
# Native PostgreSQL / Supabase Local multi-session RBAC race test.
# NEVER use this against staging or production. It requires a loopback URL and
# an otherwise-empty disposable database that has the current staging 0001 -> 0005 RBAC sequence.
set -Eeuo pipefail

: "${BBK_RBAC_TEST_DATABASE_URL:?Set BBK_RBAC_TEST_DATABASE_URL to a disposable loopback PostgreSQL/Supabase Local database}"
command -v psql >/dev/null || { echo 'BLOCKED: psql is not installed.' >&2; exit 2; }

python3 - "$BBK_RBAC_TEST_DATABASE_URL" <<'PY'
import sys
from urllib.parse import urlparse
u=urlparse(sys.argv[1])
if u.scheme not in ('postgres','postgresql') or u.hostname not in ('localhost','127.0.0.1','::1'):
    raise SystemExit('REFUSED: only a loopback PostgreSQL URL is allowed; staging/production are forbidden')
PY

psqlx() { psql "$BBK_RBAC_TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -A -t "$@"; }

# Both preflight assertions protect existing data. Do not relax these for a live DB.
preflight="$(psqlx -c "SELECT (to_regprocedure('public.bbk_invite_journalist(text)') IS NOT NULL AND to_regprocedure('public.bbk_complete_editorial_onboarding(uuid,text,smallint,text,text,text)') IS NOT NULL AND to_regprocedure('public.bbk_resign_chief_editor(text)') IS NOT NULL AND to_regclass('public.editorial_roles') IS NOT NULL)::text")"
[[ "$preflight" == true ]] || { echo 'BLOCKED: current staging RBAC RPCs/tables are not installed.' >&2; exit 2; }
lineage="$(psqlx -c "SELECT (to_regprocedure('public.bbk_invite_initial_chief(text)') IS NOT NULL AND to_regprocedure('public.bootstrap_bbk_staging_chief_editor(uuid)') IS NULL AND to_regprocedure('public.editorial_staging_recovery_probe()') IS NULL AND to_regprocedure('public.cleanup_editorial_staging_test_media(text)') IS NOT NULL)::text")"
[[ "$lineage" == true ]] || { echo 'FAIL: 0003 replacement/removal/retention function lineage is incorrect.' >&2; exit 1; }
cleanup_acl="$(psqlx -c "SELECT (NOT has_function_privilege('anon','public.cleanup_editorial_staging_test_media(text)','EXECUTE') AND NOT has_function_privilege('authenticated','public.cleanup_editorial_staging_test_media(text)','EXECUTE') AND has_function_privilege('service_role','public.cleanup_editorial_staging_test_media(text)','EXECUTE'))::text")"
[[ "$cleanup_acl" == true ]] || { echo 'FAIL: retained test cleanup RPC ACL is not service_role-only.' >&2; exit 1; }
echo 'EVIDENCE SQL: current staging RPC lineage and service-only cleanup ACL -> true'
empty="$(psqlx -c "SELECT ((SELECT count(*) FROM public.editorial_roles)=0 AND (SELECT count(*) FROM public.editorial_invitations)=0)::text")"
[[ "$empty" == true ]] || { echo 'REFUSED: role/invitation tables are not empty; use a fresh disposable DB.' >&2; exit 2; }

run="$(python3 -c 'import secrets; print(secrets.token_hex(5))')"
email_domain='bbk-rbac-test.invalid'
chief="$(cat /proc/sys/kernel/random/uuid)"
j1="$(cat /proc/sys/kernel/random/uuid)"
j2="$(cat /proc/sys/kernel/random/uuid)"
asst="$(cat /proc/sys/kernel/random/uuid)"
j3a="$(cat /proc/sys/kernel/random/uuid)"
j3b="$(cat /proc/sys/kernel/random/uuid)"
j4="$(cat /proc/sys/kernel/random/uuid)"
extra="$(cat /proc/sys/kernel/random/uuid)"
expired_user="$(cat /proc/sys/kernel/random/uuid)"
chief_email="chief-${run}@${email_domain}"
j1_email="j1-${run}@${email_domain}"
j2_email="j2-${run}@${email_domain}"
asst_email="assistant-${run}@${email_domain}"
j3a_email="j3a-${run}@${email_domain}"
j3b_email="j3b-${run}@${email_domain}"
j4_email="j4-${run}@${email_domain}"
expired_email="expired-${run}@${email_domain}"
seeded=0
cleanup() {
  if [[ "$seeded" == 1 ]]; then
    psqlx >/dev/null 2>&1 <<SQL || true
BEGIN;
DELETE FROM public.editorial_auth_outbox WHERE user_id IN ('$chief','$j1','$j2','$asst','$j3a','$j3b','$j4','$extra','$expired_user')
   OR invitation_id IN (SELECT id FROM public.editorial_invitations WHERE email LIKE '%-${run}@${email_domain}');
DELETE FROM public.editorial_role_audit WHERE actor_user_id IN ('$chief','$j1','$j2','$asst','$j3a','$j3b','$j4','$extra','$expired_user')
   OR subject_user_id IN ('$chief','$j1','$j2','$asst','$j3a','$j3b','$j4','$extra','$expired_user');
DELETE FROM public.editorial_profiles WHERE user_id IN ('$chief','$j1','$j2','$asst','$j3a','$j3b','$j4','$extra','$expired_user');
DELETE FROM public.editorial_invitations WHERE email LIKE '%-${run}@${email_domain}';
DELETE FROM public.editorial_roles WHERE user_id IN ('$chief','$j1','$j2','$asst','$j3a','$j3b','$j4','$extra','$expired_user');
DELETE FROM auth.users WHERE id IN ('$chief','$j1','$j2','$asst','$j3a','$j3b','$j4','$extra','$expired_user');
COMMIT;
SQL
  fi
}
trap cleanup EXIT

# Minimal isolated Auth rows and four active seats: one Chief, two Journalists.
psqlx >/dev/null <<SQL
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('$chief','$chief_email',now()),('$j1','$j1_email',now()),('$j2','$j2_email',now()),
 ('$extra','extra-${run}@${email_domain}',now());
INSERT INTO public.editorial_roles(user_id,role,status) VALUES
 ('$chief','chief_editor','active'),('$j1','journalist','active'),('$j2','journalist','active');
-- The CI fixture seeds live roles after migration; mirror the migration's
-- existing-journalist slot backfill for these two pre-existing reporters.
UPDATE public.editorial_journalist_slots SET user_id='$j1' WHERE slot_number=1;
UPDATE public.editorial_journalist_slots SET user_id='$j2' WHERE slot_number=2;
COMMIT;
SQL
baseline_slot_state="$(psqlx -c "SELECT (SELECT count(*) FROM public.editorial_journalist_slots WHERE user_id IS NOT NULL)||','||(SELECT count(*) FROM public.editorial_journalist_slots WHERE invitation_id IS NOT NULL)")"
echo "EVIDENCE SQL: initial journalist slot ledger (assigned,reserved) -> $baseline_slot_state"
[[ "$baseline_slot_state" == '2,0' ]] || { echo 'FAIL: initial journalist slot backfill fixture is inconsistent' >&2; exit 1; }
seeded=1

auth_call() {
  local uid="$1" email="$2" query="$3" input rc=0
  input="$(mktemp)"
  {
    printf '%s\n' '\set VERBOSITY verbose' 'BEGIN;' 'SET LOCAL ROLE authenticated;'
    printf "%s\n" "SELECT set_config('request.jwt.claim.role','authenticated',true);"
    printf "SELECT set_config('request.jwt.claim.sub','%s',true);\n" "$uid"
    printf "SELECT set_config('request.jwt.claims','{\"role\":\"authenticated\",\"sub\":\"%s\",\"email\":\"%s\"}',true);\n" "$uid" "$email"
    printf '%s\n' "$query"
    [[ "$query" == *';' ]] || printf '%s\n' ';'
    printf '%s\n' 'COMMIT;' '\echo TRANSACTION_RESULT=COMMIT'
  } >"$input"
  if psql "$BBK_RBAC_TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 -A -t -f "$input"; then
    rc=0
  else
    rc=$?
  fi
  rm -f "$input"
  return "$rc"
}
service_call() {
  local query="$1" input rc=0
  input="$(mktemp)"
  {
    printf '%s\n' '\set VERBOSITY verbose' 'BEGIN;' 'SET LOCAL ROLE service_role;'
    printf '%s\n' "SELECT set_config('request.jwt.claim.role','service_role',true);"
    printf '%s\n' "SELECT set_config('request.jwt.claim.sub','',true);"
    printf '%s\n' "SELECT set_config('request.jwt.claims','{\"role\":\"service_role\",\"sub\":\"\"}',true);"
    printf '%s\n' "$query"
    [[ "$query" == *';' ]] || printf '%s\n' ';'
    printf '%s\n' 'COMMIT;' '\echo TRANSACTION_RESULT=COMMIT'
  } >"$input"
  if psql "$BBK_RBAC_TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 -A -t -f "$input"; then
    rc=0
  else
    rc=$?
  fi
  rm -f "$input"
  return "$rc"
}
expect_auth_sqlstate() {
  local label="$1" uid="$2" email="$3" query="$4" expected="$5" file state
  file="$(mktemp)"
  if auth_call "$uid" "$email" "$query" >"$file" 2>&1; then
    rm -f "$file"; echo "FAIL: $label unexpectedly succeeded" >&2; return 1
  fi
  state="$(grep -hE 'ERROR:' "$file" | sed -nE 's/.*ERROR: *([0-9A-Z]{5}).*/\1/p' | head -n1)"
  rm -f "$file"
  [[ "$state" == "$expected" ]] || { echo "FAIL: $label returned SQLSTATE $state, expected $expected" >&2; return 1; }
  echo "EVIDENCE SQLSTATE: $label -> $state"
}

race_pair() {
  local label="$1" actor1="$2" email1="$3" sql1="$4" actor2="$5" email2="$6" sql2="$7" expected="$8" dir
  dir="$(mktemp -d)"
  local go="$dir/go"
  ( until [[ -e "$go" ]]; do sleep 0.01; done; auth_call "$actor1" "$email1" "$sql1" ) >"$dir/a.out" 2>"$dir/a.err" & local p1=$!
  ( until [[ -e "$go" ]]; do sleep 0.01; done; auth_call "$actor2" "$email2" "$sql2" ) >"$dir/b.out" 2>"$dir/b.err" & local p2=$!
  : > "$go"
  local s1=0 s2=0
  wait "$p1" || s1=$?
  wait "$p2" || s2=$?
  local successes=0 failures=0
  [[ $s1 -eq 0 ]] && successes=$((successes+1)) || failures=$((failures+1))
  [[ $s2 -eq 0 ]] && successes=$((successes+1)) || failures=$((failures+1))
  if [[ $successes -ne 1 || $failures -ne 1 ]]; then
    cat "$dir"/*.out "$dir"/*.err >&2
    if [[ "$label" == 'third journalist slot reservation' ]]; then
      psqlx -c "SELECT 'SLOT|'||slot_number||'|'||COALESCE(invitation_id::text,'-')||'|'||COALESCE(user_id::text,'-') FROM public.editorial_journalist_slots ORDER BY slot_number" >&2
      psqlx -c "SELECT 'CAPACITY|'||(SELECT count(*) FROM public.editorial_roles WHERE role='journalist' AND status IN ('pending_approval','active'))||'|'||(SELECT count(*) FROM public.editorial_invitations WHERE target_role='journalist' AND status='pending')" >&2
      psqlx -c "SELECT 'INVITE|'||email||'|'||status||'|'||COALESCE(id::text,'-') FROM public.editorial_invitations WHERE target_role='journalist' ORDER BY email" >&2
      printf 'RACE_A_RC=%s OUT=%s ERR=%s\n' "$s1" "$(tr '\n' ';' <"$dir/a.out")" "$(tr '\n' ';' <"$dir/a.err")" >&2
      printf 'RACE_B_RC=%s OUT=%s ERR=%s\n' "$s2" "$(tr '\n' ';' <"$dir/b.out")" "$(tr '\n' ';' <"$dir/b.err")" >&2
    fi
    rm -rf "$dir"
    echo "FAIL: $label expected exactly one commit and one SQL refusal; got success=$successes failure=$failures" >&2
    return 1
  fi
  if ! grep -Eq "$expected" "$dir/a.err" "$dir/b.err"; then
    cat "$dir"/*.out "$dir"/*.err >&2
    rm -rf "$dir"
    echo "FAIL: $label losing request did not return expected SQLSTATE $expected" >&2
    return 1
  fi
  local rejected
  rejected="$(grep -hE 'ERROR:' "$dir/a.err" "$dir/b.err" | head -n 1 | sed -E 's/.*ERROR: *([0-9A-Z]{5}).*/\1/')"
  echo "EVIDENCE SQLSTATE: $label loser -> $rejected; expected pattern=$expected"
  rm -rf "$dir"
  echo "PASS: $label — one of two concurrent calls commits; loser receives expected database refusal"
}

assistant_rpc_log="$(mktemp)"
assistant_rpc_rc=0
psqlx >"$assistant_rpc_log" 2>&1 <<SQL || assistant_rpc_rc=$?
\set VERBOSITY verbose
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','$chief',true);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"$chief","email":"$chief_email"}',true);
SELECT public.bbk_invite_assistant_chief('$asst_email') AS rpc_invitation_id \gset
\echo RPC_RESULT_ID=:rpc_invitation_id
COMMIT;
\echo TRANSACTION_RESULT=COMMIT
SQL
assistant_rpc_output="$(tr '\n' ';' <"$assistant_rpc_log")"
echo "EVIDENCE ASSISTANT INVITE RPC EXIT=${assistant_rpc_rc} TRANSCRIPT=${assistant_rpc_output}"
rm -f "$assistant_rpc_log"
[[ "$assistant_rpc_rc" -eq 0 ]] || { echo 'FAIL: Assistant invitation RPC transaction failed' >&2; exit 1; }
assistant_email="$(psqlx -c "SELECT email FROM public.editorial_invitations WHERE target_role='assistant_chief_editor' AND status='pending'")"
if [[ -z "$assistant_email" ]]; then
  psqlx -c "SELECT 'ASSISTANT_AFTER_RPC|'||id||'|'||email||'|'||target_role||'|'||status||'|'||created_at::text||'|'||COALESCE(accepted_at::text,'NULL') FROM public.editorial_invitations WHERE target_role='assistant_chief_editor' ORDER BY created_at,id"
  echo 'FAIL: Assistant invitation reservation missing after successful RPC connection transcript' >&2
  exit 1
fi
assistant_invite="$(psqlx -c "SELECT id FROM public.editorial_invitations WHERE email='$assistant_email' AND status='pending'")"
psqlx -c "INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('$asst','$assistant_email',now())" >/dev/null
assistant_onboarding_log="$(mktemp)"
assistant_onboarding_rc=0
psqlx >"$assistant_onboarding_log" 2>&1 <<SQL || assistant_onboarding_rc=$?
\set VERBOSITY verbose
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','$asst',true);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"$asst","email":"$assistant_email"}',true);
SELECT public.bbk_complete_editorial_onboarding('$assistant_invite','$assistant_email'::text,34::smallint,'prefer_not_to_say',NULL,'+60123456789');
COMMIT;
\echo TRANSACTION_RESULT=COMMIT
SQL
assistant_onboarding_output="$(tr '\n' ';' <"$assistant_onboarding_log")"
echo "EVIDENCE ASSISTANT ONBOARDING EXIT=${assistant_onboarding_rc} TRANSCRIPT=${assistant_onboarding_output}"
rm -f "$assistant_onboarding_log"
[[ "$assistant_onboarding_rc" -eq 0 ]] || { echo 'FAIL: Assistant onboarding RPC transaction failed' >&2; exit 1; }
assistant_role_state="$(psqlx -c "SELECT role||':'||status FROM public.editorial_roles WHERE user_id='$asst'")"
echo "EVIDENCE SQL: assistant role after explicit onboarding commit -> ${assistant_role_state:-NONE}"
[[ "$assistant_role_state" == 'assistant_chief_editor:active' ]] || { echo 'FAIL: Assistant onboarding did not persist the active role' >&2; exit 1; }
assistant_suspend_log="$(mktemp)"
assistant_suspend_rc=0
psqlx >"$assistant_suspend_log" 2>&1 <<SQL || assistant_suspend_rc=$?
\set VERBOSITY verbose
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','$chief',true);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"$chief","email":"$chief_email"}',true);
SELECT public.bbk_set_assistant_chief_status('$asst','suspended','native suspension test');
SELECT 'SAME_TRANSACTION_STATUS='||role||':'||status FROM public.editorial_roles WHERE user_id='$asst';
COMMIT;
\echo TRANSACTION_RESULT=COMMIT
SELECT 'POST_COMMIT_STATUS='||role||':'||status FROM public.editorial_roles WHERE user_id='$asst';
SQL
assistant_suspend_output="$(tr '\n' ';' <"$assistant_suspend_log")"
echo "EVIDENCE ASSISTANT SUSPEND EXIT=${assistant_suspend_rc} TRANSCRIPT=${assistant_suspend_output}"
rm -f "$assistant_suspend_log"
[[ "$assistant_suspend_rc" -eq 0 ]] || { echo 'FAIL: Assistant suspension RPC transaction failed' >&2; exit 1; }
assistant_status_after_suspend="$(psqlx -c "SELECT role||':'||status FROM public.editorial_roles WHERE user_id='$asst'")"
assistant_access_probe="$(auth_call "$asst" "$assistant_email" "SELECT auth.uid()::text||'|'||current_setting('request.jwt.claim.role')||'|'||(SELECT status FROM public.editorial_roles WHERE user_id=auth.uid())||'|'||public.is_bbk_editor()" 2>/dev/null)"
assistant_suspended="$(printf '%s\n' "$assistant_access_probe" | grep '|' | tail -n 1 | awk -F'|' '{print $4}')"
echo "EVIDENCE ASSISTANT ACCESS PROBE: status=${assistant_status_after_suspend:-NONE}; transcript=${assistant_access_probe//$'\n'/;}"
[[ "$assistant_status_after_suspend" == 'assistant_chief_editor:suspended' && "$assistant_suspended" == false ]] || { echo 'FAIL: suspended Assistant role/status predicate mismatch' >&2; exit 1; }
auth_call "$chief" "$chief_email" "SELECT public.bbk_set_assistant_chief_status('$asst','active','native reactivation test')" >/dev/null
chief_status_acl="$(psqlx -c "SELECT (NOT has_function_privilege('authenticated','public.bbk_set_chief_editor_status(uuid,text,text)','EXECUTE') AND has_function_privilege('service_role','public.bbk_set_chief_editor_status(uuid,text,text)','EXECUTE'))::text")"
[[ "$chief_status_acl" == true ]] || { echo 'FAIL: Chief suspension RPC is not service_role-only' >&2; exit 1; }
expect_auth_sqlstate 'authenticated editor cannot suspend Chief' "$chief" "$chief_email" "SELECT public.bbk_set_chief_editor_status('$chief','suspended','denial test')" '42501'
chief_suspend_log="$(mktemp)"
chief_suspend_rc=0
psqlx >"$chief_suspend_log" 2>&1 <<SQL || chief_suspend_rc=$?
\set VERBOSITY verbose
BEGIN;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claims','{"role":"service_role","sub":""}',true);
SELECT public.bbk_set_chief_editor_status('$chief','suspended','operator suspension test');
SELECT 'SAME_TRANSACTION_STATUS='||role||':'||status FROM public.editorial_roles WHERE user_id='$chief';
COMMIT;
\echo TRANSACTION_RESULT=COMMIT
SELECT 'POST_COMMIT_STATUS='||role||':'||status FROM public.editorial_roles WHERE user_id='$chief';
SQL
chief_suspend_output="$(tr '\n' ';' <"$chief_suspend_log")"
echo "EVIDENCE CHIEF SUSPEND EXIT=${chief_suspend_rc} TRANSCRIPT=${chief_suspend_output}"
rm -f "$chief_suspend_log"
[[ "$chief_suspend_rc" -eq 0 ]] || { echo 'FAIL: Chief suspension RPC transaction failed' >&2; exit 1; }
chief_status_after_suspend="$(psqlx -c "SELECT role||':'||status FROM public.editorial_roles WHERE user_id='$chief'")"
chief_access_probe="$(auth_call "$chief" "$chief_email" "SELECT (SELECT status FROM public.editorial_roles WHERE user_id=auth.uid())||'|'||public.is_bbk_chief_editor()" 2>/dev/null)"
chief_access="$(printf '%s\n' "$chief_access_probe" | grep '|' | tail -n 1 | awk -F'|' '{print $2}')"
echo "EVIDENCE CHIEF ACCESS PROBE: status=${chief_status_after_suspend:-NONE}; transcript=${chief_access_probe//$'\n'/;}"
[[ "$chief_status_after_suspend" == 'chief_editor:suspended' && "$chief_access" == false ]] || { echo 'FAIL: suspended Chief retained editor authorization' >&2; exit 1; }
chief_reactivate_log="$(mktemp)"
chief_reactivate_rc=0
psqlx >"$chief_reactivate_log" 2>&1 <<SQL || chief_reactivate_rc=$?
\set VERBOSITY verbose
BEGIN;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claims','{"role":"service_role","sub":""}',true);
SELECT public.bbk_set_chief_editor_status('$chief','active','operator reactivation test');
SELECT 'SAME_TRANSACTION_STATUS='||role||':'||status FROM public.editorial_roles WHERE user_id='$chief';
COMMIT;
\echo TRANSACTION_RESULT=COMMIT
SELECT 'POST_COMMIT_STATUS='||role||':'||status FROM public.editorial_roles WHERE user_id='$chief';
SQL
chief_reactivate_output="$(tr '\n' ';' <"$chief_reactivate_log")"
echo "EVIDENCE CHIEF REACTIVATION EXIT=${chief_reactivate_rc} TRANSCRIPT=${chief_reactivate_output}"
rm -f "$chief_reactivate_log"
[[ "$chief_reactivate_rc" -eq 0 ]] || { echo 'FAIL: Chief reactivation RPC transaction failed' >&2; exit 1; }
chief_status_after_reactivation="$(psqlx -c "SELECT role||':'||status FROM public.editorial_roles WHERE user_id='$chief'")"
chief_reactivation_probe="$(auth_call "$chief" "$chief_email" "SELECT (SELECT status FROM public.editorial_roles WHERE user_id=auth.uid())||'|'||public.is_bbk_editor()" 2>/dev/null)"
echo "EVIDENCE CHIEF REACTIVATION STATUS: status=${chief_status_after_reactivation:-NONE}; probe=${chief_reactivation_probe//$'\n'/;}"
[[ "$chief_status_after_reactivation" == 'chief_editor:active' && "$chief_reactivation_probe" == *'active|true'* ]] || { echo 'FAIL: Chief reactivation did not restore database editor authorization' >&2; exit 1; }
echo 'PASS: Assistant suspension/reactivation and service-role-only Chief suspension queue Auth changes; DB role predicates deny suspended sessions immediately'
expect_auth_sqlstate 'existing Auth identity with editorial role cannot be reinvited' "$chief" "$chief_email" "SELECT public.bbk_invite_journalist('$j1_email')" '55000'
expect_auth_sqlstate 'existing unassigned Auth identity requires operator review' "$chief" "$chief_email" "SELECT public.bbk_invite_journalist('extra-${run}@${email_domain}')" '55000'
psqlx -c "INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('$expired_user','$expired_email',now())" >/dev/null
expired_invite="$(psqlx -c "WITH ins AS (INSERT INTO public.editorial_invitations(email,target_role,status,created_by,created_at,expires_at) VALUES('$expired_email','journalist','pending','$chief',now()-interval '10 days',now()-interval '3 days') RETURNING id) SELECT id FROM ins")"
expect_auth_sqlstate 'expired invitation cannot assign a role' "$expired_user" "$expired_email" "SELECT public.bbk_complete_editorial_onboarding('$expired_invite','Expired test'::text,34::smallint,'prefer_not_to_say',NULL,'+60123456789')" '42501'
onboarding_args="$(psqlx -c "SELECT pg_catalog.pg_get_function_arguments('public.bbk_complete_editorial_onboarding(uuid,text,smallint,text,text,text)'::regprocedure)")"
[[ "$onboarding_args" != *p_role* ]] || { echo 'FAIL: onboarding RPC exposes client role parameter' >&2; exit 1; }
echo 'PASS: exact onboarding RPC signature has no client-selected role parameter'

race_pair 'third journalist slot reservation' "$chief" "$chief_email" \
  "SELECT public.bbk_invite_journalist('$j3a_email')" "$chief" "$chief_email" \
  "SELECT public.bbk_invite_journalist('$j3b_email')" '54000'

winning_email="$(psqlx -c "SELECT email FROM public.editorial_invitations WHERE target_role='journalist' AND status='pending'")"
case "$winning_email" in
  "$j3a_email") winning_uid="$j3a" ;;
  "$j3b_email") winning_uid="$j3b" ;;
  *) echo 'FAIL: expected exactly one pending journalist invitation' >&2; exit 1 ;;
esac
psqlx -c "INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('$j3a','$j3a_email',now()),('$j3b','$j3b_email',now())" >/dev/null
winning_invite="$(psqlx -c "SELECT id FROM public.editorial_invitations WHERE email='$winning_email' AND status='pending'")"
claim="SELECT public.bbk_complete_editorial_onboarding('$winning_invite','Concurrency journalist'::text,34::smallint,'prefer_not_to_say',NULL,'+60123456789')"
if [[ "$winning_uid" == "$j3a" ]]; then loser_uid="$j3b"; loser_email="$j3b_email"; else loser_uid="$j3a"; loser_email="$j3a_email"; fi
race_pair 'competing onboarding requests for the last journalist seat (one invitation, two identities)' \
  "$winning_uid" "$winning_email" "$claim" "$loser_uid" "$loser_email" "$claim" '42501|55000|23505'
expect_auth_sqlstate 'accepted invitation cannot be claimed a second time' "$winning_uid" "$winning_email" "$claim" '42501'
auth_call "$chief" "$chief_email" "SELECT public.bbk_reject_journalist('$winning_uid','native rejection acceptance test')" >/dev/null
rejection_state="$(psqlx -c "SELECT r.status||'|'||(SELECT event FROM public.editorial_role_audit a WHERE a.subject_user_id=r.user_id ORDER BY a.id DESC LIMIT 1)||'|'||(SELECT operation FROM public.editorial_auth_outbox o WHERE o.user_id=r.user_id ORDER BY o.id DESC LIMIT 1)||'|'||(SELECT count(*) FROM public.editorial_journalist_slots s WHERE s.user_id=r.user_id) FROM public.editorial_roles r WHERE r.user_id='$winning_uid'")"
[[ "$rejection_state" == 'terminated|journalist_rejected|disable_login|0' ]] || { echo "FAIL: journalist rejection did not audit, ban, and release the slot: $rejection_state" >&2; exit 1; }
auth_call "$chief" "$chief_email" "SELECT public.bbk_invite_journalist('$j4_email')" >/dev/null
replacement_invite="$(psqlx -c "SELECT id FROM public.editorial_invitations WHERE email='$j4_email' AND status='pending'")"
psqlx -c "INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('$j4','$j4_email',now())" >/dev/null
replacement_claim="SELECT public.bbk_complete_editorial_onboarding('$replacement_invite','Replacement journalist'::text,34::smallint,'prefer_not_to_say',NULL,'+60123456789')"
auth_call "$j4" "$j4_email" "$replacement_claim" >/dev/null
auth_call "$chief" "$chief_email" "SELECT public.bbk_approve_journalist('$j4')" >/dev/null

echo 'PASS: editor rejection is audited, disables the rejected identity and atomically releases capacity for a replacement invite'
counts="$(psqlx -c "SELECT (SELECT count(*) FROM public.editorial_roles WHERE role='chief_editor' AND status='active')||','||(SELECT count(*) FROM public.editorial_roles WHERE role='assistant_chief_editor' AND status='active')||','||(SELECT count(*) FROM public.editorial_roles WHERE role='journalist' AND status='active')||','||(SELECT count(*) FROM public.editorial_roles WHERE status='active')")"
[[ "$counts" == '1,1,3,5' ]] || { echo "FAIL: active role counts are $counts, expected 1,1,3,5" >&2; exit 1; }
echo "EVIDENCE SQL: active count by invariant (Chief,Assistant,Journalists,total) -> $counts"
slot_counts="$(psqlx -c "SELECT (SELECT count(*) FROM public.editorial_journalist_slots WHERE user_id IS NOT NULL)||','||(SELECT count(*) FROM public.editorial_journalist_slots WHERE invitation_id IS NOT NULL)")"
[[ "$slot_counts" == '3,0' ]] || { echo "FAIL: journalist slot ledger is $slot_counts, expected 3 assigned and 0 reserved invitations" >&2; exit 1; }
echo "EVIDENCE SQL: journalist capacity slots (assigned,reserved) -> $slot_counts"
echo 'PASS: database state is exactly one active Chief, one Assistant, three Journalists, five active total'
auth_call "$asst" "$asst_email" "SELECT public.bbk_set_journalist_status('$j4','suspended','native suspension acceptance test')" >/dev/null
journalist_suspended="$(psqlx -c "SELECT r.status||'|'||(SELECT event FROM public.editorial_role_audit a WHERE a.subject_user_id=r.user_id ORDER BY a.id DESC LIMIT 1)||'|'||(SELECT operation FROM public.editorial_auth_outbox o WHERE o.user_id=r.user_id ORDER BY o.id DESC LIMIT 1)||'|'||(SELECT count(*) FROM public.editorial_journalist_slots s WHERE s.user_id=r.user_id) FROM public.editorial_roles r WHERE r.user_id='$j4'")"
[[ "$journalist_suspended" == 'suspended|journalist_suspended|disable_login|0' ]] || { echo "FAIL: journalist suspension was not immediately audited/disabled and released: $journalist_suspended" >&2; exit 1; }
auth_call "$asst" "$asst_email" "SELECT public.bbk_set_journalist_status('$j4','active','native reactivation acceptance test')" >/dev/null
journalist_reactivated="$(psqlx -c "SELECT r.status||'|'||(SELECT event FROM public.editorial_role_audit a WHERE a.subject_user_id=r.user_id ORDER BY a.id DESC LIMIT 1)||'|'||(SELECT operation FROM public.editorial_auth_outbox o WHERE o.user_id=r.user_id ORDER BY o.id DESC LIMIT 1)||'|'||(SELECT count(*) FROM public.editorial_journalist_slots s WHERE s.user_id=r.user_id) FROM public.editorial_roles r WHERE r.user_id='$j4'")"
[[ "$journalist_reactivated" == 'active|journalist_reactivated|enable_login|1' ]] || { echo "FAIL: journalist reactivation did not reclaim/audit/enable: $journalist_reactivated" >&2; exit 1; }
echo 'PASS: existing journalist session is denied on suspension; audited reactivation reclaims a DB slot and queues Auth re-enable'

# The partial unique office index and per-user primary key are last-line integrity
# guards even if a privileged operator bypasses the RPC/advisory-lock path.
expect_unique_violation() {
  local label="$1" sql="$2" error_file state
  error_file="$(mktemp)"
  if psqlx -c "$sql" >"$error_file" 2>&1; then
    rm -f "$error_file"; echo "FAIL: $label was accepted" >&2; return 1
  fi
  state="$(grep -hE 'ERROR:' "$error_file" | sed -nE 's/.*ERROR: *([0-9A-Z]{5}).*/\1/p' | head -n1)"
  rm -f "$error_file"
  [[ "$state" == '23505' ]] || { echo "FAIL: $label returned SQLSTATE $state, expected 23505" >&2; return 1; }
  echo "EVIDENCE SQLSTATE: $label -> $state (unique_violation)"
}
expect_unique_violation 'second active Chief' "INSERT INTO public.editorial_roles(user_id,role,status) VALUES('$extra','chief_editor','active')"
expect_unique_violation 'second active Assistant' "INSERT INTO public.editorial_roles(user_id,role,status) VALUES('$extra','assistant_chief_editor','active')"
psqlx -c "INSERT INTO public.editorial_roles(user_id,role,status) VALUES('$extra','journalist','terminated')" >/dev/null
expect_unique_violation 'second role row for one Auth identity' "INSERT INTO public.editorial_roles(user_id,role,status) VALUES('$extra','assistant_chief_editor','terminated')"
echo 'PASS: office partial unique indexes reject duplicate Chief/Assistant; role primary key rejects a second role for one Auth identity'

# Force an error after the succession RPC inside the caller transaction; all
# role updates, audit events and outbox writes must roll back with the caller.
before_audit="$(psqlx -c "SELECT count(*) FROM public.editorial_role_audit WHERE event IN ('chief_resigned','succession_promoted')")"
before_outbox="$(psqlx -c "SELECT count(*) FROM public.editorial_auth_outbox WHERE operation='disable_login' AND user_id='$chief'")"
rollback_error="$(mktemp)"
if auth_call "$chief" "$chief_email" "SELECT public.bbk_resign_chief_editor('rollback probe'); SELECT 1/0" >"$rollback_error" 2>&1; then
  rm -f "$rollback_error"; echo 'FAIL: forced failure transaction unexpectedly committed' >&2; exit 1
fi
rollback_sqlstate="$(grep -hE 'ERROR:' "$rollback_error" | sed -nE 's/.*ERROR: *([0-9A-Z]{5}).*/\1/p' | head -n1)"
rm -f "$rollback_error"
[[ "$rollback_sqlstate" == '22012' ]] || { echo "FAIL: forced rollback returned SQLSTATE $rollback_sqlstate, expected 22012" >&2; exit 1; }
echo "EVIDENCE SQLSTATE: forced post-succession division-by-zero -> $rollback_sqlstate (division_by_zero)"
rollback_state="$(psqlx -c "SELECT (SELECT role||':'||status FROM public.editorial_roles WHERE user_id='$chief')||','||(SELECT role||':'||status FROM public.editorial_roles WHERE user_id='$asst')||','||(SELECT count(*) FROM public.editorial_role_audit WHERE event IN ('chief_resigned','succession_promoted'))||','||(SELECT count(*) FROM public.editorial_auth_outbox WHERE operation='disable_login' AND user_id='$chief')")"
[[ "$rollback_state" == "chief_editor:active,assistant_chief_editor:active,$before_audit,$before_outbox" ]] || { echo "FAIL: succession failure did not roll back atomically: $rollback_state" >&2; exit 1; }
echo 'PASS: forced post-succession transaction error rolls back roles, audit and Auth outbox together'

auth_call "$chief" "$chief_email" "SELECT public.bbk_resign_chief_editor('native concurrency test succession')" >/dev/null
succession="$(psqlx -c "SELECT (SELECT count(*) FROM public.editorial_roles WHERE role='chief_editor' AND status='active')||','||(SELECT count(*) FROM public.editorial_roles WHERE role='assistant_chief_editor' AND status='active')||','||(SELECT role||':'||status FROM public.editorial_roles WHERE user_id='$asst')||','||(SELECT role||':'||status FROM public.editorial_roles WHERE user_id='$chief')")"
[[ "$succession" == '1,0,chief_editor:active,chief_editor:terminated' ]] || { echo "FAIL: succession invariant violated: $succession" >&2; exit 1; }
echo 'PASS: committed succession keeps one active Chief and vacates Assistant office'
echo 'PASS: native multi-session concurrency/integrity/rollback suite completed on disposable loopback database'
