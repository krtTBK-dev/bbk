# Staging backend SQL / operations audit

Scope reviewed: SQL under `supabase/staging/`, `supabase/candidates/`, and `scripts/ci/`, plus `.github/workflows/editorial-staging.yml`. No production migration or manually-run remote SQL was used.

## Classification and decisions

| Area | Classification | Action |
|---|---|---|
| Applied staging migrations `0001`, `0002`, `0003` | RLS, data validation, immutable projections, Storage bucket and ACL preflights are security/data-integrity guards; these migrations are already recorded remotely. | Preserved byte-for-byte. Follow-up migration remains the supported change path. |
| Pending `0004_editorial_rbac_onboarding_succession.sql` | Role/status/profile/invitation `CHECK`s and `REVOKE`s enforce authorization and data integrity. Projection existence and `security_invoker`/`security_barrier` checks prevent an unsafe public projection. Three journalist slots are a product capacity rule. | Preserved. Only legacy object drops are tolerant (`IF EXISTS`) so absent functions/old index or check do not stop an otherwise compatible migration. No RLS, role check, or public projection guard was weakened. |
| `storage_policies_editorial.sql` and candidate `0004_storage_policies_dashboard.sql` | Bucket-scoped editor write policies, authenticated checks, and refusal to merge unknown permissive Storage policies are security guards. | Preserved; no blanket policy deletion or wider public write grants. |
| Candidate `rls_auto_enable_fail_closed.sql` | Exact owner/body/ACL/event-trigger checks scope a one-time security remediation to a known target. | Preserved and kept candidate-only; not a staging migration. |
| Candidate rollback `0004_rollback_empty_baseline.sql` | Empty-data, ownership and policy checks prevent destructive rollback when editorial or Storage data exists. | Preserved; not applied. |
| Other candidate SQL (`0001` legacy, `0002` security remediation, `0003` editorial backend, `0004` hardened baseline) | Candidate-specific preflights and RLS/role restrictions. | Not promoted or replayed; checked as un-applied candidates. |
| Staging backup workflow | Exact CLI patch, exact migration-history list, exact table-set equality, empty Auth user and Storage object requirements, exact migration-file digest, and backup dependency blocked normal apply/deploy operations. | Removed/relaxed. Backup is an independent manual operation; its schema/data exports include `public`, `bbk_public_projection`, and the post-0004 `bbk_internal` schema. RBAC apply runs without it, and deploy depends on RBAC only. CLI is no longer tied to a patch release, migration history is shape-validated, required table names are a subset, and Auth/Storage counts are audit metadata (their rows/bytes are not exported). |
| Backup/restore role environment | Supabase-managed API roles were not created before restoring role grants, causing SQLSTATE `42704` (`anon` missing). | Provision local-only managed role/schema fixtures before role restore; source database remains read-only. |
| Role-dump validator | Line-level statement whitelist rejected harmless PostgreSQL 17 role syntax and unquoted role names. | Replaced with statement-class validation; accepts valid role DDL, membership GRANT/REVOKE, and ordinary SET/RESET. Still rejects superuser/creation/replication/BYPASSRLS escalation (except fixed Supabase `service_role` BYPASSRLS), password values, privileged role memberships, dangerous SET, unknown SQL, and psql commands other than a matched PostgreSQL dump guard pair. |
| `scripts/ci/staging-editorial-fingerprint.sql` | Read-only snapshot of the required BBK relations and managed-component counts. | Kept read-only. Restore equality now compares exported BBK rows and bucket metadata only; Auth identities, Storage objects/policies and unrelated extra tables no longer gate the staging migration. |
| `staging-migration-history.sql` / local restore fixture | Metadata query and disposable test-only managed schema fixtures. | Kept; fixture is still isolated from Supabase. |
| `assert-bbk-local-postflight.sql`, `supabase-backup-restore-rehearsal.sh`, and `bbk-supabase-backup-restore.yml` | Legacy, manually approved rehearsal wired to a main-only workflow and a different fixed project ref. Empty Storage remains required only to certify that this separate artifact is complete because it has no object-byte exporter. | Removed source function-body MD5 and candidate-file SHA gates; the source trigger still must satisfy ownership, SECURITY DEFINER, fixed search path, enabled state, and event coverage. Candidate SQL is required to exist and is exercised only on disposable Local Stack. CLI moved from one exact patch to latest. The separate empty-object complete-backup check and its main-only project gate remain; this job is not a dependency of staging RBAC apply/deploy and was not run. |

## Safety boundary

The workflow is now explicitly restricted to `bbk-mvp-staging` and the fixed staging Supabase project ref; its public Supabase URL is derived from that approved ref rather than a separately configured variable. No production trigger branch is accepted. Auth users, Storage objects, secrets, RLS, policy predicates, authenticated editor checks, and least-privilege grants are not made public or copied into the SQL artifact. The logical backup is intentionally partial; it no longer blocks migration/deployment merely because managed Auth/Storage data exists.

## Addendum — live migration ledger reconciliation (2026-12-11)

A fresh read-only query of staging project `xoilwpfffnhzemvftwxs` on 2026-12-11 returned **14 applied migration versions**, through `20261210115159_editorial_complaint_notification_outbox`:

| Version | Applied migration |
|---|---|
| `20261206130000` | `bbk_editorial_staging_bootstrap` |
| `20261207083702` | `editorial_staging_bootstrap_and_recovery` |
| `20261207095402` | `bbk_mvp_public_projection` |
| `20261208000000` | `bbk_editorial_rbac_onboarding_succession` |
| `20261208010000` | `fix_initial_chief_service_role_bootstrap` |
| `20261208051151` | `bbk_newsroom_media_editor_policies` |
| `20261208060000` | `bbk_public_complaint_portal` |
| `20261208070000` | `bbk_manage_editorial_complaint_acl` |
| `20261208080000` | `bbk_staging_recovery_cleanup_acl` |
| `20261209212120` | `editorial_homepage_visual_layout` |
| `20261209213418` | `restore_orphaned_staging_chief_acceptance_fixture` |
| `20261210004416` | `public_article_byline_projection` |
| `20261210044143` | `service_role_article_source_count` |
| `20261210115159` | `editorial_complaint_notification_outbox` |

The GitHub directory `supabase/staging/` currently contains five numbered migration SQL files (`0001`–`0005`; it also contains an unused `0003` RBAC draft). The current `.github/workflows/editorial-staging.yml` temporary CLI workdir copies only the five numbered files above into its migration directory before calling `supabase db push`. The nine later applied versions listed above do not have corresponding numbered SQL files in `supabase/staging/`.

**Operational consequence:** the previous paragraph in this audit describing `0004` as pending is superseded: live staging records `0004` and `0005` as applied. More importantly, the repository migration source and the live remote migration ledger are no longer demonstrated to be a complete, reproducible chain. A future `db push` can encounter remote migration versions missing from the local migration directory. Do not dispatch `apply-rbac-schema` or `deploy-and-e2e` until the nine later SQL definitions are recovered from their authoritative change records, reviewed, committed with their exact versions, and a non-mutating migration-list/dry-run confirms parity.

Do **not** use `supabase migration repair` merely to silence this discrepancy: it changes migration tracking metadata, not database schema. Do not delete remote migration records, replay the five historical files, or reset the staging project to manufacture parity. The live project remains `ACTIVE_HEALTHY`; this addendum records a source-control/migration-history reproducibility issue, not proof that current staging tables are damaged.

This finding is separate from production activation. Production project `mplzoqudbzrevhehghbc` remains at zero reported public tables and zero reported migration versions; production activation remains **NO-GO** pending independently verifiable database and Storage recovery evidence, final reviewed SQL hashes, and explicit CTO approval.
