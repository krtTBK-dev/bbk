#!/usr/bin/env python3
"""Static guards for optional staging backup and staging-only RBAC workflow."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
workflow = (ROOT / '.github/workflows/editorial-staging.yml').read_text()
script = (ROOT / 'scripts/ci/staging-rbac-logical-backup-restore.sh').read_text()
fingerprint = (ROOT / 'scripts/ci/staging-editorial-fingerprint.sql').read_text()
prereq = (ROOT / 'scripts/ci/staging-restore-managed-prerequisites.sql').read_text()
validator = (ROOT / 'scripts/ci/validate_supabase_role_dump.py').read_text()

checks = {
    'target ref/project are staging-only and URL is pinned from approved project ref': "refs/heads/bbk-mvp-staging" in workflow and workflow.count('https://xoilwpfffnhzemvftwxs.supabase.co') >= 4 and 'BBK_STAGING_SUPABASE_URL' not in workflow and "EXPECTED_PROJECT_REF='xoilwpfffnhzemvftwxs'" in script,
    'backup remains manually available as a separate operation': "inputs.operation == 'backup-restore-rbac'" in workflow,
    'RBAC application no longer depends on logical backup': re.search(r'apply-rbac-schema:\n    if:[^\n]+\n(?!    needs:)', workflow) is not None,
    'deployment still depends on RBAC migration': 'needs: apply-rbac-schema' in workflow,
    'CLI compatibility is not locked to one exact patch release': 'supabase@latest' in workflow and "test \"$(supabase --version)\"" not in workflow,
    'migration file presence replaces exact digest gate': 'test -s supabase/staging/0004_editorial_rbac_onboarding_succession.sql' in workflow and '53f1d5133a771922510c910c0a2d43d896cd0ce709a379f52d559132585022d5' not in workflow,
    'migration history accepts evolving history rows': 'expected_history' not in script and 'isinstance(history, list)' in script,
    'required tables are a subset; unknown tables do not block backup': 'expected.issubset(set(value.get(\'tables\', {})))' in script,
    'non-empty Auth/Storage counts are not backup prerequisites': "value.get('auth_user_count') != 0" not in script and "value.get('storage_object_count') != 0" not in script,
    'Auth identities and Storage objects remain outside the artifact and are not compared': 'auth_and_storage_rows_are_not_exported' in script and "source.pop(metadata_only, None)" in script,
    'pre-existing Supabase roles are provisioned before isolated roles restore': script.index('staging-restore-managed-prerequisites.sql') < script.index('< "$BBK_BACKUP_DIR/roles.sql"'),
    'separate schema/data dumps cover public, projections and private implementation schema': '--role-only --file "$BBK_BACKUP_DIR/roles.sql"' in script and '--schema public,bbk_public_projection,bbk_internal' in script and '--data-only --use-copy --schema public,bbk_public_projection,bbk_internal' in script,
    'PostgreSQL 17 role dump guard is paired and tested': 'DUMP_GUARD' in validator and 'test_validate_supabase_role_dump.py' in workflow,
    'validator supports ordinary safe SET/RESET and unquoted roles': 'SET_PREFIX' in validator and '_role_name' in validator,
    'validator rejects actual role privilege escalation and psql commands': 'privilege-escalating role attribute found' in validator and 'unapproved psql meta-command' in validator,
    'restore emits only safe SQLSTATE/category diagnostics': 'VERBOSITY=verbose' in script and 'role-restore-errors.txt' in script and 'schema-restore-errors.txt' in script and 'restore_class=' in script,
    'all exported BBK rows are compared while managed storage policy counts are metadata': "source.get('tables') == restored.get('tables')" in script and "'storage_object_policy_count': source['storage_object_policy_count']" in script,
    'manifest/checksum remains attached to completed artifact': "'sha256':" in script and 'sha256sum --check --strict SHA256SUMS' in script,
    'isolated auth/storage stubs are local and not production SQL changes': 'Local Postgres 17 restore-only stand-ins' in prereq and 'CREATE TABLE IF NOT EXISTS auth.users' in prereq,
    'fingerprint remains read-only': fingerprint.lstrip().upper().startswith('SELECT '),
}
failures = [name for name, passed in checks.items() if not passed]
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
