#!/usr/bin/env python3
"""Static safety checks for the manual BBK backup/restore rehearsal.

This test never starts Supabase, invokes psql/pg_dump, reads credentials, or
contacts the network. It checks shell variable declarations, repository paths,
artifact wiring, candidate hashes, and explicitly known failure-control patterns.
"""
from __future__ import annotations

import hashlib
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

    # Candidate hashes in the script must match the checked-out SQL bytes. This
    # deliberately reports a mismatch; it never rewrites a hash automatically.
    expected_hashes = {
        "EXPECTED_RLS_FIX_SHA256": "supabase/candidates/rls_auto_enable_fail_closed.sql",
        "EXPECTED_0004_SHA256": "supabase/candidates/0004_editorial_baseline_hardened.sql",
    }
    for variable, relative in expected_hashes.items():
        match = re.search(rf"^readonly {variable}='([0-9a-f]{{64}})'$", script, re.MULTILINE)
        if not match:
            failures.append(f"missing or malformed SHA-256 constant: {variable}")
            continue
        actual = hashlib.sha256((ROOT / relative).read_bytes()).hexdigest()
        if match.group(1) != actual:
            failures.append(
                f"candidate hash mismatch for {relative}: configured={match.group(1)} actual={actual}"
            )

    # Artifact must reference the same output layout as the script, and must not
    # upload raw SQL, the tar archive, or log files.
    checks = {
        "script writes encrypted output beneath OUT_DIR": 'readonly OUT_DIR="$BBK_WORK_ROOT/encrypted"' in script,
        "workflow selects encrypted files": "/encrypted/*.age" in workflow,
        "workflow selects ciphertext checksum": "/encrypted/*.sha256" in workflow,
        "workflow selects safe result JSON": "/bbk-backup-${{ github.run_id }}/result.json" in workflow,
        "artifact retention is explicitly bounded": "retention-days: 7" in workflow,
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
    print("- candidate paths exist and SHA-256 values match current files")
    print("- artifact paths select ciphertext/checksum/status only")
    print("- strict error handling present; no 'set +e' or unconditional '|| true'")
    print("No workflow, database, Docker stack, or SQL was executed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
