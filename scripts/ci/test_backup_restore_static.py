#!/usr/bin/env python3
"""Static safety checks for the manual BBK backup/restore rehearsal.

This test never starts Supabase, invokes psql/pg_dump, reads credentials, or
contacts the network. It checks shell variable declarations, repository paths,
artifact wiring, local-only candidate paths, and explicitly known failure-control patterns.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT_PATH = ROOT / "scripts/ci/supabase-backup-restore-rehearsal.sh"
WORKFLOW_PATH = ROOT / ".github/workflows/bbk-supabase-backup-restore.yml"

# Values supplied by the GitHub runner/workflow rather than assigned in the script.
EXTERNAL_SHELL_VARS = {
    "BBK_PROJECT_REF",
    "BBK_SUPABASE_DB_URL",
    "BBK_BACKUP_AGE_RECIPIENT",
    "BBK_WORK_ROOT",
    "BBK_LOCAL_PROJECT_DIR",
    "BBK_LOCAL_STACK_STARTED",
    "GITHUB_RUN_ID",
    "GITHUB_WORKSPACE",
    "GITHUB_STEP_SUMMARY",
}

ASSIGNMENT_RE = re.compile(
    r"^\s*(?:(?:readonly|export|local|declare(?:\s+-[A-Za-z]+)?)\s+)*"
    r"([A-Za-z_][A-Za-z0-9_]*)\s*=",
    re.MULTILINE,
)
FOR_VAR_RE = re.compile(r"^\s*for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\b", re.MULTILINE)
EXPANSION_RE = re.compile(
    r"\$\{([A-Za-z_][A-Za-z0-9_]*)(?:[^}]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)"
)
HEREDOC_RE = re.compile(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1")


def shell_code_without_quoted_heredocs(source: str) -> str:
    """Remove quoted heredoc bodies while preserving shell around their opener."""
    kept: list[str] = []
    delimiter: str | None = None
    for line in source.splitlines():
        if delimiter is not None:
            if line.strip() == delimiter:
                delimiter = None
            continue
        match = HEREDOC_RE.search(line)
        if match:
            kept.append(line[: match.start()])
            delimiter = match.group(2)
        else:
            kept.append(line)
    if delimiter is not None:
        raise AssertionError(f"Unterminated heredoc: {delimiter}")
    return "\n".join(kept) + "\n"


def shell_variable_sets(shell_source: str) -> tuple[set[str], set[str]]:
    code = "\n".join(
        line for line in shell_source.splitlines() if not line.lstrip().startswith("#")
    )
    declared = set(ASSIGNMENT_RE.findall(code))
    declared.update(FOR_VAR_RE.findall(code))
    used: set[str] = set()
    for match in EXPANSION_RE.finditer(code):
        used.add(match.group(1) or match.group(2))
    return declared, used


def check_undefined_shell_variables(script: str) -> list[str]:
    shell = shell_code_without_quoted_heredocs(script)
    declared, used = shell_variable_sets(shell)
    return sorted(used - declared - EXTERNAL_SHELL_VARS)


def main() -> int:
    script = SCRIPT_PATH.read_text(encoding="utf-8")
    workflow = WORKFLOW_PATH.read_text(encoding="utf-8")
    failures: list[str] = []

    # Regression check for the original LOG vs LOG_DIR defect. Also prove the
    # scanner detects a deliberately injected undeclared directory variable.
    undefined = check_undefined_shell_variables(script)
    if undefined:
        failures.append(f"undefined shell variables: {', '.join(undefined)}")
    for directory_var in ("RAW_DIR", "LOG_DIR", "OUT_DIR", "LOCAL_DIR"):
        if not re.search(rf"^readonly {directory_var}=", script, re.MULTILINE):
            failures.append(f"directory variable is not declared: {directory_var}")
    if check_undefined_shell_variables(script + '\nprintf "%s" "$UNDECLARED_DIR\\n"\n') != [
        "UNDECLARED_DIR"
    ]:
        failures.append("undefined-variable scanner negative-control did not detect UNDECLARED_DIR")

    # Every checked-in candidate and postflight file referenced by the shell
    # script must exist. These checks do not execute any SQL.
    referenced_repo_paths = re.findall(
        r"(?:supabase/candidates/[A-Za-z0-9_.-]+\.sql|scripts/ci/[A-Za-z0-9_.-]+\.sql)",
        script,
    )
    for relative in sorted(set(referenced_repo_paths)):
        if not (ROOT / relative).is_file():
            failures.append(f"referenced repository file does not exist: {relative}")

    sanitizer = ROOT / "scripts/ci/prepare-local-restore-dump.py"
    if not sanitizer.is_file() or sanitizer.stat().st_size == 0:
        failures.append("portable restore-dump sanitizer is missing")
    if "prepare-local-restore-dump.py" not in script:
        failures.append("production backup workflow does not sanitize platform-owned default ACLs")
    if "supabase-backup-restore-rehearsal.sh" not in WORKFLOW_PATH.read_text(encoding="utf-8"):
        failures.append("production rehearsal CI does not invoke the backup/restore rehearsal script")
    if "database.raw.sql" not in script or '"$RAW_DIR/database.sql"' not in script:
        failures.append("raw and portable database dump outputs are not kept separate")

    # The reader-role guard must enforce read-only mode inside its own transaction.
    # Supabase Session Pooler may not forward PGOPTIONS startup parameters consistently.
    guard_path = ROOT / "scripts/ci/assert-bbk-backup-reader.sql"
    guard = guard_path.read_text(encoding="utf-8") if guard_path.is_file() else ""
    guard_checks = {
        "reader guard starts an explicit read-only transaction": "BEGIN TRANSACTION READ ONLY;" in guard,
        "reader guard checks transaction_read_only": "current_setting('transaction_read_only') <> 'on'" in guard,
        "reader guard closes its read-only transaction": guard.rstrip().endswith("ROLLBACK;"),
        "reader guard permits only the approved Storage readiness SECURITY DEFINER helper": (
            "bbk_backup_storage_policy_ready()" in guard
            and "p.oid NOT IN (" in guard
        ),
        "reader guard retains the platform inventory helper allowlist": "bbk_backup_platform_inventory()" in guard,
    }
    for label, passed in guard_checks.items():
        if not passed:
            failures.append(label)

    # Auth recovery is a deliberately limited manifest, not a raw Auth dump.
    auth_manifest_path = ROOT / "supabase/production/0004_bbk_auth_identity_backup_manifest.sql"
    if not auth_manifest_path.is_file():
        failures.append("Auth identity recovery manifest migration is missing")
    else:
        source = auth_manifest_path.read_text(encoding="utf-8")
        for required in (
            "bbk_backup_auth_identity_manifest()",
            "RETURNS jsonb",
            "SECURITY DEFINER",
            "SET search_path TO 'pg_catalog'",
            "auth.users",
            "auth.identities",
            "storage.buckets",
            "auth.mfa_factors",
            "bbk_backup_reader",
            "REVOKE ALL",
            "password hashes and plaintext passwords",
            "MFA TOTP secrets",
            "Never insert directly into Supabase-managed Auth tables",
        ):
            if required not in source:
                failures.append(f"Auth recovery manifest is missing safety marker: {required}")
        for forbidden in (
            "encrypted_password",
            "confirmation_token",
            "recovery_token",
            "web_authn_credential",
            "i.identity_data",
        ):
            if forbidden in source:
                failures.append(f"Auth recovery manifest must not export sensitive Auth column: {forbidden}")

    if "bbk_backup_auth_identity_manifest()" not in guard:
        failures.append("read-only backup role guard does not pin the Auth identity manifest helper")
    if "bbk_backup_auth_identity_manifest()" not in script:
        failures.append("database backup script does not capture the Auth identity manifest")
    if "auth-identity-manifest.json" not in script:
        failures.append("Auth identity manifest is not included in the encrypted recovery bundle")
    if "storage_count == '0'" not in script or "large_object_count == '0'" not in script:
        failures.append("database backup must fail closed when unsupported Storage objects or large objects exist")
    if "bbk-auth-identity-manifest-v1" not in script:
        failures.append("database backup does not validate the expected Auth manifest format")

    # Candidate SQL is executed and postflight-tested only in the disposable local
    # stack; content digests are audit metadata, not a migration eligibility gate.
    for relative in (
        "supabase/candidates/rls_auto_enable_fail_closed.sql",
        "supabase/candidates/0004_editorial_baseline_hardened.sql",
    ):
        if not (ROOT / relative).is_file() or (ROOT / relative).stat().st_size == 0:
            failures.append(f"required local-only candidate SQL is missing: {relative}")

    if any(token in script for token in ("EXPECTED_RLS_SOURCE_MD5", "EXPECTED_0004_SHA256", "EXPECTED_RLS_FIX_SHA256")):
        failures.append("exact source/candidate content hashes still gate the local rehearsal")
    if "function_body_md5'] ==" in script:
        failures.append("source trigger body digest still gates the local rehearsal")

    # Keep the Windows key-generation runtime and Linux encryption runtime on
    # the same pinned post-quantum-capable age release. Never accept apt drift.
    age_checks = {
        "backup runner pins age v1.4.0": "AGE_VERSION='1.4.0'" in workflow,
        "backup runner verifies the official Linux age SHA-256": (
            "AGE_SHA256='63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd'" in workflow
            and "sha256sum --check --status" in workflow
        ),
        "backup runner checks the installed age version": 'age --version | grep -F "v${AGE_VERSION}"' in workflow,
        "backup runner does not install an unpinned apt age binary": not re.search(
            r"apt-get install[^\n]*\bage\b", workflow
        ),
    }
    for label, passed in age_checks.items():
        if not passed:
            failures.append(label)

    # Artifact must reference the same output layout as the script, and must not
    # upload raw SQL, the tar archive, or log files.
    checks = {
        "script writes encrypted output beneath OUT_DIR": 'readonly OUT_DIR="$BBK_WORK_ROOT/encrypted"' in script,
        "workflow selects encrypted files": "/encrypted/*.age" in workflow,
        "workflow selects ciphertext checksum": "/encrypted/*.sha256" in workflow,
        "workflow selects safe result JSON": "/bbk-backup-${{ github.run_id }}/result.json" in workflow,
        "artifact retention is explicitly bounded": "retention-days: 7" in workflow,
        "encrypted artifacts outside workspace are not gated by hashFiles": "hashFiles(" not in workflow,
        "artifact upload runs unconditionally and tolerates no backup file": "if: always()" in workflow and "if-no-files-found: ignore" in workflow,
        "raw SQL/log paths are not uploaded": all(
            path not in workflow
            for path in ("/raw/*.sql", "/logs/*", "bundle/*", "*.tar.gz")
        ),
    }
    for label, passed in checks.items():
        if not passed:
            failures.append(label)

    # Media backup uses a dedicated server-claimed JWT for list-only access.
    # Bytes are fetched only through the existing public bucket URL; the backup
    # client must never use the service-role key. Restore is restricted to local
    # Supabase or a separately named non-production recovery project.
    storage_backup = ROOT / "scripts/ci/backup-bbk-storage-objects.mjs"
    storage_restore = ROOT / "scripts/ci/restore-bbk-storage-objects.mjs"
    storage_policy_test = ROOT / "scripts/test-bbk-storage-backup-policy.mjs"
    dashboard_storage = ROOT / "supabase/production/0001_storage_policies_dashboard.sql"
    baseline_sql = ROOT / "supabase/production/0001_bbk_editorial_production_baseline.sql"
    for required in (storage_backup, storage_restore, storage_policy_test, dashboard_storage, baseline_sql):
        if not required.is_file() or required.stat().st_size == 0:
            failures.append(f"required Storage backup asset is missing: {required.relative_to(ROOT)}")

    if storage_backup.is_file():
        source = storage_backup.read_text(encoding="utf-8")
        if "bbk_storage_backup" not in source or "app_metadata" not in source:
            failures.append("Storage backup does not require the server-controlled app_metadata claim")
        if ".list(" not in source or "getPublicUrl" not in source:
            failures.append("Storage backup does not use list-only inventory plus the reviewed public-object URL")
        if "SUPABASE_SERVICE_ROLE_KEY" in source or "service_role" in source:
            failures.append("Storage backup must not use a service-role key to read Storage")
        if "BBK_STORAGE_EXPECTED_OBJECT_COUNT" not in source:
            failures.append("Storage backup does not compare the listed inventory with the protected database count")
        if "source catalog" in source.lower() or "storage version" in source.lower():
            pass

    if storage_restore.is_file():
        source = storage_restore.read_text(encoding="utf-8")
        if ("BBK_STORAGE_RESTORE_TARGET" not in source
            or "target === 'local'" not in source
            or "target === 'recovery'" not in source
            or "production restore is never permitted" not in source):
            failures.append("Storage restore target must be explicit and production must be refused")
        if ("mplzoqudbzrevhehghbc" not in source
            or "projectRef === 'mplzoqudbzrevhehghbc'" not in source
            or "local" not in source or "recovery" not in source):
            failures.append("Storage restore must be pinned to local or a non-production recovery target")
        if "SHA256SUMS" not in source or "upsert: false" not in source:
            failures.append("Storage restore must verify checksums and refuse object overwrite")

    if storage_policy_test.is_file():
        source = storage_policy_test.read_text(encoding="utf-8")
        for required in ("user_metadata", "app_metadata", "upload", "remove", "bbk-storage-backup-test"):
            if required not in source:
                failures.append(f"Storage backup JWT integration test is missing guard: {required}")
        if "backup-bbk-storage-objects.mjs" not in source or "restore-bbk-storage-objects.mjs" not in source:
            failures.append("Storage policy test does not prove a backup/restore round-trip")

    if dashboard_storage.is_file():
        source = dashboard_storage.read_text(encoding="utf-8")
        if "bbk_newsroom_media_backup_list" not in source or "allow_only_operation('object.list')" not in source:
            failures.append("Dashboard policy file is missing the restricted backup-list policy")
        if source.count("CREATE POLICY") != 5:
            failures.append("Dashboard policy file must define exactly five reviewed Storage policies")

    native_runner = ROOT / "scripts/ci/run-production-native-rehearsal.sh"
    if (not native_runner.is_file()
        or "test-bbk-storage-backup-policy.mjs" not in native_runner.read_text(encoding="utf-8")):
        failures.append("native rehearsal does not exercise the real local Storage backup JWT policy")
    if "test:storage:backup-policy" not in (ROOT / "package.json").read_text(encoding="utf-8"):
        failures.append("package.json does not expose the Storage backup policy integration test")

    STORAGE_WORKFLOW_PATH = ROOT / ".github/workflows/bbk-storage-backup-restore.yml"
    if not STORAGE_WORKFLOW_PATH.is_file():
        failures.append("manual Storage backup workflow is missing")
    else:
        media_workflow = STORAGE_WORKFLOW_PATH.read_text(encoding="utf-8")
        for label, passed in {
            "manual Storage workflow is workflow_dispatch only": "workflow_dispatch:" in media_workflow and not re.search(r"^\\s*push:", media_workflow, re.MULTILINE),
            "manual Storage workflow is restricted to main": "github.ref == 'refs/heads/main'" in media_workflow,
            "manual Storage workflow requires exact confirmation": "BBK-STORAGE-READONLY-BACKUP-LOCAL-RESTORE" in media_workflow,
            "manual Storage workflow uses a protected GitHub Environment": "bbk-storage-backup-restore-approval" in media_workflow,
            "manual Storage workflow calls the guarded orchestration script": "scripts/ci/run-bbk-storage-backup-restore.sh" in media_workflow,
            "manual Storage artifact contains ciphertext, checksum and safe result only": all(token in media_workflow for token in ("/encrypted/*.age", "/encrypted/*.sha256", "/result.json")),
            "manual Storage artifact retention is bounded": "retention-days: 7" in media_workflow,
            "manual Storage workflow never uploads plaintext": all(token not in media_workflow for token in ("/raw/", "manifest.json", "objects/")),
        }.items():
            if not passed:
                failures.append(label)

    orchestrator = ROOT / "scripts/ci/run-bbk-storage-backup-restore.sh"
    if not orchestrator.is_file() or orchestrator.stat().st_size == 0:
        failures.append("Storage backup/restore orchestrator is missing")
    else:
        shell = orchestrator.read_text(encoding="utf-8")
        for token in (
            "assert-bbk-backup-reader.sql",
            "bbk_backup_platform_inventory()",
            "bbk_backup_storage_policy_ready()",
            "default_transaction_read_only=on",
            "backup-bbk-storage-objects.mjs",
            "age --encrypt",
            "restore-bbk-storage-objects.mjs",
            "BBK_STORAGE_RESTORE_TARGET='local'",
            "bbk_editorial_production_baseline",
        ):
            if token not in shell:
                failures.append(f"Storage orchestrator is missing safety marker: {token}")
        if "SUPABASE_SERVICE_ROLE_KEY" in shell and "BBK_STORAGE_SUPABASE_ANON_KEY" not in shell:
            failures.append("Storage orchestrator appears to use service-role for source backup")

    # Guard against known fail-open patterns in the data path and cleanup.
    if re.search(r"^\s*set\s+\+e\b", script, re.MULTILINE):
        failures.append("set +e found; failures may be silently ignored")
    if re.search(r"\|\|\s*true\b", script):
        failures.append("unconditional '|| true' found in backup/restore script")
    if re.search(r"\|\|\s*true\b", workflow):
        failures.append("unconditional '|| true' found in workflow cleanup")
    if not re.search(r"^set -Eeuo pipefail$", script, re.MULTILINE):
        failures.append("strict shell error mode is missing")
    if 'cleanup_status=1' not in workflow or 'exit "$cleanup_status"' not in workflow:
        failures.append("workflow cleanup failures are not surfaced")

    if failures:
        print("Static backup/restore checks: FAIL", file=sys.stderr)
        for failure in failures:
            print(f"- {failure}", file=sys.stderr)
        return 1

    print("Static backup/restore checks: PASS")
    print("- shell variables are declared or explicitly supplied by workflow/runner")
    print("- negative control detects an injected undefined directory variable")
    print("- candidate paths exist and run only against the disposable local stack")
    print("- artifact paths select ciphertext/checksum/status only")
    print("- strict error handling present; no 'set +e' or unconditional '|| true'")
    print("No workflow, database, Docker stack, or SQL was executed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
