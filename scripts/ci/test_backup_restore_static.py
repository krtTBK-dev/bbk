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
