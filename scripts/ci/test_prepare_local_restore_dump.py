#!/usr/bin/env python3
"""Regression tests for safe local restore-dump preparation."""
from __future__ import annotations

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "scripts/ci/prepare-local-restore-dump.py"
spec = importlib.util.spec_from_file_location("prepare_local_restore_dump", MODULE_PATH)
if spec is None or spec.loader is None:
    raise RuntimeError("Could not load restore-dump preparation module")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def main() -> None:
    sql = (
        "-- pg_dump header\n"
        "ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public "
        "GRANT ALL ON SEQUENCES TO postgres;\n"
        "ALTER DEFAULT PRIVILEGES FOR ROLE \"supabase_auth_admin\" IN SCHEMA auth "
        "GRANT SELECT ON TABLES TO dashboard_user;\n"
        "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public "
        "GRANT SELECT ON TABLES TO bbk_backup_reader;\n"
        "CREATE TABLE public.bbk_probe (id integer);\n"
    )
    prepared, removed = module.prepare(sql)
    assert "supabase_admin" not in prepared
    assert "supabase_auth_admin" not in prepared
    assert (
        "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public "
        "GRANT SELECT ON TABLES TO bbk_backup_reader;"
    ) in prepared
    assert "CREATE TABLE public.bbk_probe" in prepared
    assert removed == {"supabase_admin": 1, "supabase_auth_admin": 1}

    try:
        module.prepare(
            "ALTER DEFAULT PRIVILEGES FOR ROLE unknown_owner IN SCHEMA public "
            "GRANT SELECT ON TABLES TO app_role;\n"
        )
    except ValueError as exc:
        assert "unapproved default-privilege owner" in str(exc)
    else:
        raise AssertionError("Unapproved default-privilege owner must be rejected")

    try:
        module.prepare(
            "ALTER DEFAULT PRIVILEGES FOR ROLE postgres\n"
            "IN SCHEMA public GRANT SELECT ON TABLES TO app_role;\n"
        )
    except ValueError as exc:
        assert "unsupported ALTER DEFAULT PRIVILEGES" in str(exc)
    else:
        raise AssertionError("Multi-line default-privilege statements must be rejected")

    print(
        "PASS: managed platform default ACLs are omitted only from local restore; "
        "postgres-owned BBK defaults are retained; unknown/multiline owners fail closed."
    )


if __name__ == "__main__":
    main()
