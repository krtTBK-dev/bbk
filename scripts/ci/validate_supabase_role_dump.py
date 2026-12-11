#!/usr/bin/env python3
"""Safety checks for Supabase/PostgreSQL role-only dumps.

This deliberately validates statement classes and privilege-bearing attributes,
not an enumerated SQL grammar: PostgreSQL can add harmless SET clauses without
forcing a validator release. The dump is restored only into an isolated DB.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

DUMP_GUARD = re.compile(r"^\\(restrict|unrestrict) ([A-Za-z0-9_+/=-]{8,128})$", re.IGNORECASE)
ROLE_PREFIX = re.compile(r"^(?:CREATE|ALTER)\s+(?:ROLE|USER|GROUP)\b", re.IGNORECASE)
MEMBERSHIP = re.compile(r"^(GRANT|REVOKE)\b", re.IGNORECASE)
SET_PREFIX = re.compile(r"^(SET|RESET)\b", re.IGNORECASE)
IDENT = r'(?:"(?:[^"]|"")*"|[A-Za-z_][A-Za-z0-9_$]*)'
PRIVILEGED_OPTIONS = re.compile(
    r"(?<![A-Za-z0-9_])(?:SUPERUSER|CREATEDB|CREATEROLE|REPLICATION|BYPASSRLS)(?![A-Za-z0-9_])",
    re.IGNORECASE,
)
DANGEROUS_SET = re.compile(
    r"\b(?:ROLE|SESSION\s+AUTHORIZATION|AUTHORIZATION)\b"
    r"|\bsession_replication_role\b"
    r"|\ballow_system_table_mods\b"
    r"|\brow_security\s*(?:=|TO)\s*(?:off|false)\b",
    re.IGNORECASE,
)
SECRET_VALUE = re.compile(
    r"\b(?:PASSWORD|JWT_SECRET|DB_URI|TOKEN|CREDENTIAL|PRIVATE_KEY)\s*(?:=|TO)\s*"
    r"(?:'[^']+'|\"[^\"]+\"|[^\s;,]+)", re.IGNORECASE,
)
URI_USERINFO = re.compile(r"[a-z][a-z0-9+.-]*://[^\s/@:]+:[^\s/@]+@", re.IGNORECASE)


def _remove_comments_and_split(text: str) -> tuple[list[str], list[str], bool]:
    """Strip SQL comments, split at unquoted semicolons, collect psql commands."""
    out: list[str] = []
    statements: list[str] = []
    psql: list[str] = []
    i = 0
    state = "normal"
    dollar_tag = ""
    block_depth = 0
    line_start = True
    terminated = True
    while i < len(text):
        c = text[i]
        if state == "line_comment":
            if c == "\n":
                state = "normal"; out.append(c); line_start = True
            i += 1; continue
        if state == "block_comment":
            if text.startswith("/*", i):
                block_depth += 1; i += 2; continue
            if text.startswith("*/", i):
                block_depth -= 1; i += 2
                if block_depth == 0: state = "normal"
                continue
            i += 1; continue
        if state == "single":
            out.append(c)
            if c == "'":
                if i + 1 < len(text) and text[i + 1] == "'":
                    out.append(text[i + 1]); i += 2; continue
                state = "normal"
            elif c == "\\" and i + 1 < len(text):
                out.append(text[i + 1]); i += 2; continue
            i += 1; continue
        if state == "double":
            out.append(c)
            if c == '"':
                if i + 1 < len(text) and text[i + 1] == '"':
                    out.append(text[i + 1]); i += 2; continue
                state = "normal"
            i += 1; continue
        if state == "dollar":
            if text.startswith(dollar_tag, i):
                out.append(dollar_tag); i += len(dollar_tag); state = "normal"; continue
            out.append(c); i += 1; continue

        if line_start:
            j = i
            while j < len(text) and text[j] in " \t\r": j += 1
            if j < len(text) and text[j] == "\\":
                end = text.find("\n", j)
                if end < 0: end = len(text)
                psql.append(text[j:end].strip())
                i = end
                continue
        if text.startswith("--", i):
            state = "line_comment"; i += 2; continue
        if text.startswith("/*", i):
            state = "block_comment"; block_depth = 1; i += 2; continue
        if c == "'": state = "single"; out.append(c); i += 1; line_start = False; terminated = False; continue
        if c == '"': state = "double"; out.append(c); i += 1; line_start = False; terminated = False; continue
        if c == "$":
            match = re.match(r"\$[A-Za-z_][A-Za-z0-9_]*\$|\$\$", text[i:])
            if match:
                dollar_tag = match.group(0); state = "dollar"; out.append(dollar_tag)
                i += len(dollar_tag); line_start = False; terminated = False; continue
        if c == ";":
            statement = "".join(out).strip()
            if statement: statements.append(statement)
            out.clear(); i += 1; terminated = True; line_start = False; continue
        out.append(c)
        if c == "\n": line_start = True
        elif c not in " \t\r": line_start = False; terminated = False
        i += 1
    tail = "".join(out).strip()
    if tail:
        statements.append(tail)
    balanced = state in ("normal", "line_comment") and not tail
    return statements, psql, balanced and terminated


def _role_name(statement: str) -> str | None:
    match = re.match(rf"^(?:CREATE|ALTER)\s+(?:ROLE|USER|GROUP)\s+({IDENT})", statement, re.IGNORECASE)
    if not match: return None
    name = match.group(1)
    if name.startswith('"'): return name[1:-1].replace('""', '"').lower()
    return name.lower()


def _membership_roles(statement: str) -> tuple[str, list[str], list[str]] | None:
    """Parse only SQL-standard role membership GRANT/REVOKE shapes."""
    match = re.match(r"^(GRANT|REVOKE)\s+(.+?)\s+(TO|FROM)\s+(.+)$", statement, re.IGNORECASE | re.DOTALL)
    if not match:
        return None
    verb, granted_text, direction, grantee_text = match.groups()
    if (verb.upper() == "GRANT" and direction.upper() != "TO") or (verb.upper() == "REVOKE" and direction.upper() != "FROM"):
        return None
    if verb.upper() == "REVOKE":
        granted_text = re.sub(r"^ADMIN\s+OPTION\s+FOR\s+", "", granted_text, flags=re.IGNORECASE)
    grantee_text = re.split(r"\s+(?:WITH|GRANTED\s+BY)\s+", grantee_text, maxsplit=1, flags=re.IGNORECASE)[0]
    def parse_names(value: str) -> list[str] | None:
        if not re.fullmatch(rf"\s*{IDENT}(?:\s*,\s*{IDENT})*\s*", value):
            return None
        names = re.findall(IDENT, value)
        return [name[1:-1].replace('""', '"').lower() if name.startswith('"') else name.lower() for name in names]
    granted = parse_names(granted_text)
    grantees = parse_names(grantee_text)
    if not granted or not grantees:
        return None
    return verb.upper(), granted, grantees


def validate(text: str) -> list[str]:
    failures: list[str] = []
    statements, psql, well_formed = _remove_comments_and_split(text)
    if not statements:
        failures.append("role dump contains no SQL statements")
    if not well_formed:
        failures.append("role dump has an unterminated SQL statement or literal")
    if URI_USERINFO.search(text):
        failures.append("possible credential material in roles.sql")
    if SECRET_VALUE.search(text):
        failures.append("possible secret value in roles.sql")

    if psql:
        guards = [DUMP_GUARD.fullmatch(line) for line in psql]
        if (len(psql) != 2 or any(m is None for m in guards)
            or guards[0].group(1).lower() != "restrict"
            or guards[1].group(1).lower() != "unrestrict"
            or guards[0].group(2) != guards[1].group(2)):
            failures.append("unapproved psql meta-command or invalid PostgreSQL dump guards")

    for statement in statements:
        normalized = re.sub(r"\s+", " ", statement).strip()
        if ROLE_PREFIX.match(normalized):
            role = _role_name(normalized)
            if role is None:
                failures.append("role statement has no valid role name")
                break
            options = PRIVILEGED_OPTIONS.findall(normalized)
            # Supabase's service_role is intentionally BYPASSRLS; allowing this
            # fixed platform role does not permit an application role to escalate.
            if any(opt.upper() != "BYPASSRLS" for opt in options) or (
                any(opt.upper() == "BYPASSRLS" for opt in options) and role != "service_role"
            ):
                failures.append("privilege-escalating role attribute found")
                break
            if re.search(r"\bPASSWORD\b", normalized, re.IGNORECASE):
                failures.append("role password material is not accepted")
                break
            continue
        if MEMBERSHIP.match(normalized):
            roles = _membership_roles(normalized)
            if roles is None:
                failures.append("unsupported GRANT/REVOKE statement shape")
                break
            verb, granted, grantees = roles
            if re.search(r"\bWITH\s+ADMIN\s+(?:OPTION|TRUE)\b|\bGRANTED\s+BY\b", normalized, re.IGNORECASE):
                failures.append("role membership admin delegation is not accepted")
                break
            canonical_api_grant = (
                set(granted) <= {"anon", "authenticated", "service_role"}
                and bool(set(granted)) and set(grantees) == {"authenticator"}
            )
            if verb == "GRANT" and any(name.startswith(("pg_", "supabase_admin", "supabase_auth_admin")) for name in granted):
                failures.append("membership grants a platform/privileged role")
                break
            # These canonical grants are Supabase's API-role inheritance chain.
            api_roles = {"anon", "authenticated", "service_role", "authenticator"}
            if verb == "GRANT" and (set(granted) & api_roles or set(grantees) & api_roles) and not canonical_api_grant:
                failures.append("membership changes a privileged Supabase API role")
                break
            continue
        if SET_PREFIX.match(normalized):
            if DANGEROUS_SET.search(normalized):
                failures.append("privilege-changing or security-disabling SET/RESET is not accepted")
                break
            continue
        if re.match(r"^COMMENT\s+ON\s+ROLE\b", normalized, re.IGNORECASE):
            continue
        failures.append("unexpected SQL statement in roles.sql (tag=" + (normalized.split(None, 1)[0].upper() if normalized else "OTHER") + ")")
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
    print("roles.sql safety checks: PASS (PostgreSQL role statements only; restore required)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
