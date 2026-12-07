#!/usr/bin/env python3
"""Static guard for the staging-only logical backup/restore gate; never connects."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
workflow = (ROOT / '.github/workflows/editorial-staging.yml').read_text()
script = (ROOT / 'scripts/ci/staging-rbac-logical-backup-restore.sh').read_text()
fingerprint = (ROOT / 'scripts/ci/staging-editorial-fingerprint.sql').read_text()
prereq = (ROOT / 'scripts/ci/staging-restore-managed-prerequisites.sql').read_text()

failures: list[str] = []
checks = {
    'fixed staging project ref and its region-specific IPv4 pooler are pinned': "EXPECTED_PROJECT_REF='xoilwpfffnhzemvftwxs'" in script and "aws-0-ap-southeast-1.pooler.supabase.com" in script,
    'separate CLI role dump is present': '--role-only --file "$BBK_BACKUP_DIR/roles.sql"' in script,
    'schema dump covers public plus installed projection schema': '--schema public,bbk_public_projection' in script,
    'separate data-only COPY dump is present': '--data-only --use-copy --schema public,bbk_public_projection' in script,
    'Auth and Storage counts fail closed if non-empty': "value.get('auth_user_count') != 0 or value.get('storage_object_count') != 0" in script,
    'Storage bucket metadata is saved and restored separately': 'storage-metadata.sql' in script and "'storage_bucket_metadata': source['storage_bucket']" in script,
    'Auth provider settings are exported as secrets-free metadata': 'export_staging_auth_config.py' in script and 'auth-config.json' in script and 'SUPABASE_ACCESS_TOKEN:' in workflow,
    'Auth metadata exporter pins the staging project and omits credentials': 'xoilwpfffnhzemvftwxs' in (ROOT / 'scripts/ci/export_staging_auth_config.py').read_text() and 'secrets_included' in (ROOT / 'scripts/ci/export_staging_auth_config.py').read_text(),
    'role dump diagnostics expose fixed validator categories, never SQL lines': 'role-validation-errors.txt' in script and 'roles.sql validation::' in script,
    'PostgreSQL 17 role-dump guard is paired and tested': 'DUMP_GUARD' in (ROOT / 'scripts/ci/validate_supabase_role_dump.py').read_text() and 'test_validate_supabase_role_dump.py' in workflow,
    'isolated roles restore reports safe SQLSTATE/category only, not role dump contents': 'VERBOSITY=verbose' in script and 'role-restore-errors.txt' in script and 'restore_class=' in script,
    'all exported table rows are compared after restore': 'source == restored' in script and "'public.editorial_categories'" in fingerprint and "'bbk_public_projection.categories'" in fingerprint,
    'backup manifest records hashes and PostgreSQL 17 restore result': "'restore': {'engine':'PostgreSQL 17 service container','status':'pass'" in script and "'sha256':" in script,
    'migration depends on backup/restore, and deployment depends on migration': 'needs: backup-restore-rbac' in workflow and 'needs: apply-rbac-schema' in workflow and "inputs.operation == 'deploy-and-e2e')" in workflow,
    'staging backup and deploy jobs refuse main/production branch': workflow.count("github.ref != 'refs/heads/main'") >= 4,
    'restore runs in a separate PostgreSQL 17.12 container': 'image: postgres:17.12' in workflow,
    'provider-backup reference gate removed': 'BBK_STAGING_VERIFIED_BACKUP_REFERENCE' not in workflow and 'staging_backup_reference' not in workflow,
    'draft 0003 is not applied as a standalone migration': '0003_editorial_rbac_onboarding_succession_DRAFT.sql' not in workflow,
    'restore fixtures are explicitly local-only and exclude user/object rows': 'Local Postgres 17 restore-only stand-ins' in prereq and 'CREATE TABLE IF NOT EXISTS auth.users' in prereq,
    'fingerprint query is read-only SELECT': fingerprint.lstrip().upper().startswith('SELECT '),
}
failures.extend(name for name, passed in checks.items() if not passed)
if re.search(r'\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|GRANT|REVOKE|CALL|COPY)\b', fingerprint, re.IGNORECASE):
    failures.append('fingerprint SQL contains a write/DDL keyword')
if 'CREATE TABLE IF NOT EXISTS auth.users' not in prereq or 'CREATE TABLE IF NOT EXISTS storage.objects' not in prereq:
    failures.append('managed schemas are not represented in the isolated restore fixture')

if failures:
    print('Staging RBAC backup/restore static checks: FAIL', file=sys.stderr)
    for failure in failures:
        print(f'- {failure}', file=sys.stderr)
    raise SystemExit(1)
print(f'Staging RBAC backup/restore static checks: PASS ({len(checks)} checks; no database/network access)')
