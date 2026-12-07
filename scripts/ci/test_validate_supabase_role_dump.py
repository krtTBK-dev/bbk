#!/usr/bin/env python3
"""Unit tests for strict validation of PostgreSQL 17 Supabase role dumps."""
from __future__ import annotations

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODULE = ROOT / "scripts/ci/validate_supabase_role_dump.py"
spec = importlib.util.spec_from_file_location("validate_supabase_role_dump", MODULE)
assert spec and spec.loader
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)


def main() -> None:
    role_sql = 'CREATE ROLE "bbk_app" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;\nRESET ALL;\n'
    token = "A1B2C3D4E5F60718293A4B5C6D7E8F90"
    guarded = f"\\restrict {token}\n{role_sql}\\unrestrict {token}\n"
    assert validator.validate(role_sql) == []
    assert validator.validate(guarded) == []
    for pg_dump_setting in (
        "SET default_transaction_read_only = off;",
        "SET client_encoding = 'UTF8';",
        "SET standard_conforming_strings = on;",
    ):
        assert validator.validate(f"{pg_dump_setting}\n{role_sql}") == []
    assert "invalid PostgreSQL dump guard directives" in validator.validate(
        f"\\restrict {token}\n{role_sql}\\unrestrict DIFFERENTTOKEN\n"
    )
    unknown_set = validator.validate(f'SET ROLE "bbk_app";\n{role_sql}')
    assert "unexpected SQL statement in roles.sql (tag=SET:role)" in unknown_set
    assert "unexpected SQL statement in roles.sql (tag=OTHER)" in validator.validate(
        f"\\! echo unsafe\n{role_sql}"
    )
    assert "privileged role attribute found in roles.sql" in validator.validate(
        'CREATE ROLE "bbk_app" WITH LOGIN SUPERUSER;\nRESET ALL;\n'
    )
    print("Supabase role dump validator tests: PASS (PostgreSQL 17 guards paired; unsafe commands and attributes rejected)")


if __name__ == "__main__":
    main()
