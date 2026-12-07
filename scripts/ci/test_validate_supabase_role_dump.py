#!/usr/bin/env python3
"""Unit tests for PostgreSQL 17 role dump safety validation."""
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
    token = "A1B2C3D4E5F60718293A4B5C6D7E8F90"
    base = (
        "CREATE ROLE bbk_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE "
        "NOREPLICATION NOBYPASSRLS;\n"
        "ALTER ROLE bbk_app SET statement_timeout TO '30s';\n"
        "SET default_transaction_read_only = off;\nRESET ALL;\n"
    )
    assert validator.validate(base) == []
    assert validator.validate(f"\\restrict {token}\n{base}\\unrestrict {token}\n") == []
    assert validator.validate('CREATE ROLE "bbk role" NOLOGIN; RESET ALL;') == []
    assert validator.validate(
        "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; "
        "CREATE ROLE service_role NOLOGIN BYPASSRLS; "
        "CREATE ROLE authenticator NOLOGIN; "
        "GRANT anon, authenticated, service_role TO authenticator; "
        "REVOKE anon FROM authenticator;"
    ) == []
    assert validator.validate("CREATE ROLE reader NOLOGIN; CREATE ROLE app NOLOGIN; GRANT reader TO app;") == []
    assert validator.validate("CREATE ROLE app NOLOGIN; GRANT reader TO app WITH ADMIN OPTION;")
    assert validator.validate("CREATE ROLE app NOLOGIN; GRANT reader TO app WITH ADMIN TRUE;")
    assert validator.validate("GRANT CREATE ON SCHEMA public TO anon;")
    assert validator.validate("CREATE ROLE internal NOLOGIN; GRANT internal TO anon;")
    assert validator.validate("CREATE ROLE bbk_app WITH LOGIN SUPERUSER;")
    assert validator.validate("CREATE ROLE bbk_app WITH BYPASSRLS;")
    assert validator.validate("SET ROLE bbk_app;")
    assert validator.validate("SET session_replication_role = replica;")
    assert validator.validate("\\! echo unsafe\nCREATE ROLE bbk_app;")
    assert validator.validate("CREATE ROLE app PASSWORD 'sensitive-value';")
    assert validator.validate("CREATE ROLE app; DROP ROLE postgres;")
    assert validator.validate(f"\\restrict {token}\nCREATE ROLE app;\\unrestrict OTHERTOKEN\n")
    assert validator.validate("-- harmless comment\nCREATE ROLE app; /* nested /* comment */ ok */ RESET ALL;") == []
    print("Supabase role dump validator tests: PASS (unquoted roles, grants, SET/RESET accepted; escalation/secrets/psql rejected)")


if __name__ == "__main__":
    main()
