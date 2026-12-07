#!/usr/bin/env python3
"""Fail-closed checks for Supabase CLI --role-only SQL before artifact packaging.

This is a safety filter, not proof that the dump contains every role needed by a
restore. Completeness is established only by restoring a real artifact locally.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

PRIVILEGED_ATTRIBUTES = re.compile(
    r"\b(?:SUPERUSER|CREATEDB|CREATEROLE|REPLICATION|BYPASSRLS)\b", re.IGNORECASE
)
SECRET_MARKERS = re.compile(
    r"\b(?:PASSWORD|JWT_SECRET|DB_URI|TOKEN|CREDENTIAL|PRIVATE_KEY)\b", re.IGNORECASE
)
URI_USERINFO = re.compile(r"[a-z][a-z0-9+.-]*://[^\s/@:]+:[^\s/@]+@", re.IGNORECASE)
MEMBERSHIP = re.compile(r"^\s*(GRANT|REVOKE)\s+(.+?)\s+(TO|FROM)\s+(.+?);\s*$", re.IGNORECASE)
IDENTIFIER = re.compile(r'"((?:[^"]|"")*)"')
ROLE_STATEMENT = re.compile(
    r'^\s*(?:CREATE|ALTER)\s+ROLE\s+"(?:[^"]|"")*".*;\s*$'
    r'|^\s*(?:GRANT|REVOKE)\b.*;\s*$'
    r'|^\s*SET\s+default_transaction_read_only\s*=\s*off\s*;\s*$'
    r"|^\s*SET\s+client_encoding\s*=\s*'UTF8'\s*;\s*$"
    r'|^\s*SET\s+standard_conforming_strings\s*=\s*on\s*;\s*$'
    r'|^\s*RESET\s+ALL\s*;\s*$',
    re.IGNORECASE,
)
# PostgreSQL 17 pg_dumpall wraps output with paired psql input-integrity
# directives. Accept only the exact paired form and matching opaque token.
DUMP_GUARD = re.compile(r"^\\(restrict|unrestrict) ([A-Za-z0-9_+/=-]{8,128})$", re.IGNORECASE)
RESERVED_OR_PRIVILEGED = {
    "anon", "authenticated", "authenticator", "dashboard_user", "pgbouncer",
    "postgres", "service_role", "supabase_admin", "supabase_auth_admin",
}


def validate(text: str) -> list[str]:
    failures: list[str] = []
    if not text.strip() or not re.search(r"(?im)^\s*RESET\s+ALL\s*;\s*$", text):
        failures.append("missing expected CLI role-dump terminator")
    if SECRET_MARKERS.search(text) or URI_USERINFO.search(text):
        failures.append("possible credential or secret material in roles.sql")
    if PRIVILEGED_ATTRIBUTES.search(text):
        failures.append("privileged role attribute found in roles.sql")
    if re.search(r"(?i)\b(?:pgrst\.(?:db_uri|jwt_secret)|pgaudit\.[^\s=]+secret)\b", text):
        failures.append("sensitive role-level configuration found in roles.sql")

    guard_lines = [line.strip() for line in text.splitlines() if line.strip().startswith("\\")]
    if guard_lines:
        parsed_guards = [DUMP_GUARD.fullmatch(line) for line in guard_lines]
        if (
            len(parsed_guards) != 2
            or any(match is None for match in parsed_guards)
            or parsed_guards[0].group(1).lower() != "restrict"
            or parsed_guards[1].group(1).lower() != "unrestrict"
            or parsed_guards[0].group(2) != parsed_guards[1].group(2)
        ):
            failures.append("invalid PostgreSQL dump guard directives")

    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("--"):
            continue
        if DUMP_GUARD.fullmatch(stripped):
            continue
        if not ROLE_STATEMENT.fullmatch(line):
            tag_match = re.match(r"^([A-Za-z][A-Za-z0-9_]*|\\[A-Za-z]+)", stripped)
            tag = tag_match.group(1).upper() if tag_match else "OTHER"
            set_match = re.match(r"^SET\s+([A-Za-z0-9_.]+)", stripped, re.IGNORECASE)
            if set_match:
                tag = f"SET:{set_match.group(1).lower()}"
            failures.append(f"unexpected SQL statement in roles.sql (tag={tag})")
            break
        if re.match(r"\s*(?:GRANT|REVOKE)\b", line, re.IGNORECASE):
            if re.search(r"\bON\s+PARAMETER\b", line, re.IGNORECASE):
                failures.append("parameter privilege statement found in roles.sql")
                break
            names = [item.replace('""', '"').lower() for item in IDENTIFIER.findall(line)]
            if any(
                name in RESERVED_OR_PRIVILEGED or name.startswith(("pg_", "supabase_"))
                for name in names
            ):
                failures.append("membership statement references a reserved/privileged role")
                break
    return failures


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: validate_supabase_role_dump.py roles.sql", file=sys.stderr)
        return 2
    try:
        content = Path(sys.argv[1]).read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        print("roles.sql could not be read as UTF-8", file=sys.stderr)
        return 2
    failures = validate(content)
    if failures:
        for failure in failures:
            print(f"roles.sql rejected: {failure}", file=sys.stderr)
        return 1
    print("roles.sql safety checks: PASS (completeness still requires local restore)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
