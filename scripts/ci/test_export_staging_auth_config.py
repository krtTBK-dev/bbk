#!/usr/bin/env python3
"""Offline tests for the secrets-free staging Auth metadata exporter."""
from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import os
import tempfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "scripts/ci/export_staging_auth_config.py"
spec = importlib.util.spec_from_file_location("export_staging_auth_config", MODULE_PATH)
assert spec and spec.loader
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class FakeResponse:
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return json.dumps({
            "site_url": "https://staging.example.test",
            "uri_allow_list": "https://staging.example.test/**",
            "disable_signup": True,
            "external_email_enabled": True,
            "mailer_autoconfirm": False,
            "smtp_host": "smtp.example.test",
            "smtp_user": "mailer-user",
            "smtp_pass": "never-write-this-secret",
            "external_google_secret": "provider-secret-must-not-leak",
        }).encode()


def main() -> None:
    with tempfile.TemporaryDirectory() as temporary:
        output = Path(temporary) / "auth-config.json"
        env = {
            "BBK_STAGING_PROJECT_REF": module.EXPECTED_PROJECT_REF,
            "SUPABASE_ACCESS_TOKEN": "test-token-not-real",
            "BBK_AUTH_CONFIG_OUTPUT": str(output),
        }
        with patch.dict(os.environ, env, clear=False), patch.object(module.urllib.request, "urlopen", return_value=FakeResponse()):
            assert module.main() == 0
        text = output.read_text()
        record = json.loads(text)
        assert record["secrets_included"] is False
        assert record["configuration"]["smtp_configured"] is True
        assert record["configuration"]["smtp_host_present"] is True
        assert "never-write-this-secret" not in text
        assert "provider-secret-must-not-leak" not in text
        assert env["SUPABASE_ACCESS_TOKEN"] not in text
        assert output.stat().st_mode & 0o777 == 0o600

        wrong_env = {**env, "BBK_STAGING_PROJECT_REF": "not-staging"}
        with patch.dict(os.environ, wrong_env, clear=False), patch.object(module.urllib.request, "urlopen") as request:
            with contextlib.redirect_stderr(io.StringIO()):
                assert module.main() == 2
            request.assert_not_called()

    print("Staging Auth metadata exporter tests: PASS (secrets filtered, output private, target pinned)")


if __name__ == "__main__":
    main()
