#!/usr/bin/env python3
"""Export only non-secret Supabase Auth configuration metadata for staging backup."""
from __future__ import annotations

import datetime as dt
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

EXPECTED_PROJECT_REF = "xoilwpfffnhzemvftwxs"
API_URL = f"https://api.supabase.com/v1/projects/{EXPECTED_PROJECT_REF}/config/auth"


def main() -> int:
    project_ref = os.environ.get("BBK_STAGING_PROJECT_REF", "")
    token = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
    output = os.environ.get("BBK_AUTH_CONFIG_OUTPUT", "")
    if project_ref != EXPECTED_PROJECT_REF or not token or not output:
        print("Staging Auth metadata export refused: required staging configuration is missing.", file=sys.stderr)
        return 2

    request = urllib.request.Request(
        API_URL,
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            if response.status != 200:
                print(f"Staging Auth metadata export failed with HTTP {response.status}.", file=sys.stderr)
                return 3
            config = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        print(f"Staging Auth metadata export failed with HTTP {exc.code}.", file=sys.stderr)
        return 3
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        print("Staging Auth metadata export failed; response details suppressed.", file=sys.stderr)
        return 3

    if not isinstance(config, dict):
        print("Staging Auth metadata export returned an unexpected shape.", file=sys.stderr)
        return 4

    safe_config = {
        "site_url": config.get("site_url"),
        "uri_allow_list": config.get("uri_allow_list"),
        "jwt_exp": config.get("jwt_exp"),
        "disable_signup": config.get("disable_signup"),
        "external_email_enabled": config.get("external_email_enabled"),
        "external_phone_enabled": config.get("external_phone_enabled"),
        "mailer_autoconfirm": config.get("mailer_autoconfirm"),
        "sms_autoconfirm": config.get("sms_autoconfirm"),
        "password_min_length": config.get("password_min_length"),
        "password_required_characters": config.get("password_required_characters"),
        "refresh_token_rotation_enabled": config.get("refresh_token_rotation_enabled"),
        "security_refresh_token_reuse_interval": config.get("security_refresh_token_reuse_interval"),
        "smtp_configured": bool(config.get("smtp_host") and config.get("smtp_user") and config.get("smtp_pass")),
        "smtp_host_present": bool(config.get("smtp_host")),
    }
    record = {
        "format": "bbk-staging-auth-config-metadata",
        "format_version": 1,
        "project_ref": EXPECTED_PROJECT_REF,
        "captured_at_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "configuration": safe_config,
        "secrets_included": False,
        "auth_user_rows_included": False,
        "note": "Supabase Auth provider configuration is metadata only and is not restored by the PostgreSQL SQL dumps.",
    }
    target = pathlib.Path(output)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    target.chmod(0o600)
    print("PASS: safe Auth configuration metadata exported; secret values omitted.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
