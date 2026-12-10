#!/usr/bin/env python3
"""Prepare an application-schema dump for restore into a managed Supabase stack.

Supabase platform roles own some default ACLs (for example supabase_admin).
A dump can include ALTER DEFAULT PRIVILEGES FOR ROLE statements for those
roles, but a restore operator is intentionally not a member of those platform
roles. The managed local stack owns and provisions those ACLs itself.

Keep postgres-owned default ACLs, which include BBK's application backup-reader
grants. Remove only explicitly known platform-owned defaults. Fail closed on
any other owner or unsupported multi-line statement.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

PLATFORM_DEFAULT_ACL_OWNERS = {
    "supabase_admin",
    "supabase_auth_admin",
    "supabase_storage_admin",
}
DEFAULT_ACL_PREFIX = re.compile(r"^\\s*ALTER\\s+DEFAULT\\s+PRIVILEGES\\b", re.IGNORECASE)
ROLE_CLAUSE = re.compile(
    r'^\\s*ALTER\\s+DEFAULT\\s+PRIVILEGES\\s+FOR\\s+ROLE\\s+'
    r'(?:"((?:""|[^"])*)"|([A-Za-z_][A-Za-z0-9_$]*))(?=\\s)',
    re.IGNORECASE,
)


def _identifier(match: re.Match[str]) -> str:
    quoted, plain = match.groups()
    return quoted.replace('""', '"') if quoted is not None else plain


def prepare(sql: str) -> tuple[str, dict[str, int]]:
    kept: list[str] = []
    removed: dict[str, int] = {}

    for line_number, line in enumerate(sql.splitlines(keepends=True), start=1):
        if not DEFAULT_ACL_PREFIX.match(line):
            kept.append(line)
            continue

        match = ROLE_CLAUSE.match(line)
        if match is None or not line.rstrip().endswith(";"):
            raise ValueError(
                f"unsupported ALTER DEFAULT PRIVILEGES statement at line {line_number}"
            )

        owner = _identifier(match)
        if owner == "postgres":
            kept.append(line)
        elif owner in PLATFORM_DEFAULT_ACL_OWNERS:
            removed[owner] = removed.get(owner, 0) + 1
        else:
            raise ValueError(
                f"unapproved default-privilege owner {owner!r} at line {line_number}"
            )

    return "".join(kept), removed


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()

    try:
        source = args.source.read_text(encoding="utf-8")
        prepared, removed = prepare(source)
        args.destination.parent.mkdir(parents=True, exist_ok=True)
        args.destination.write_text(prepared, encoding="utf-8")
        args.destination.chmod(0o600)
    except (OSError, UnicodeError, ValueError) as exc:
        print(f"Restore-dump preparation rejected: {exc}", file=sys.stderr)
        return 2

    removed_count = sum(removed.values())
    print(
        "Restore-dump preparation passed: "
        f"kept postgres-owned default ACL statements; removed "
        f"{removed_count} explicitly platform-owned statements."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
