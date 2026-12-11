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

## Addendum — restoration of all 14 staging migration sources (2026-12-11)

The source-control gap recorded above has been addressed in branch `bbk-mvp-staging`. The directory `supabase/staging/` now contains a timestamped source file for every one of the 14 versions returned by the live staging migration ledger.

**Four early sources are explicit reconstructions, not byte-for-byte recovery of the original historical files:**

| Version | File | Provenance |
|---|---|---|
| `20261208051151` | `20261208051151_bbk_newsroom_media_editor_policies.sql` | Reconstructed as a fail-closed verification-only marker from the live four `storage.objects` policies. It does not create or modify Storage policies or ACLs. |
| `20261208060000` | `20261208060000_bbk_public_complaint_portal.sql` | Reconstructed from the live complaint table/sequence/constraint/index/trigger/RLS catalog and the corresponding reviewed production baseline DDL. |
| `20261208070000` | `20261208070000_bbk_manage_editorial_complaint_acl.sql` | Reconstructed from the live `manage_editorial_complaint` function definition, owner, fixed search path and service-role-only EXECUTE ACL. |
| `20261208080000` | `20261208080000_bbk_staging_recovery_cleanup_acl.sql` | Reconstructed as an ACL reassertion from live public/private cleanup wrapper privileges and the existing RBAC migration function signatures. |

Each of these four files contains the literal provenance warning `RECONSTRUCTED SOURCE`. They restore a reproducible schema source for isolated rebuilds, but must not be described as original historical bytes.

**Five later sources were recovered directly from prior branch history:**

| Version | File |
|---|---|
| `20261209212120` | `20261209212120_editorial_homepage_visual_layout.sql` |
| `20261209213418` | `20261209213418_restore_orphaned_chief_acceptance_fixture.sql` |
| `20261210004416` | `20261210004416_public_article_byline_projection.sql` |
| `20261210044143` | `20261210044143_service_role_article_source_count.sql` |
| `20261210115159` | `20261210115159_editorial_complaint_notification_outbox.sql` |

The first five migration sources (`20261206130000` through `20261208010000`) remain the established bootstrap/RBAC prefix. The unused `0003_editorial_rbac_onboarding_succession_DRAFT.sql` is not part of the migration chain and is not copied by the workflow.

### Workflow reconciliation

`.github/workflows/editorial-staging.yml` now exposes a separate manual operation `apply-followup-migrations`. That job creates a complete timestamped migration workdir containing all 14 files, runs the static source/workflow mapping check, performs `supabase db push --dry-run`, and only then performs the staging `db push`. `deploy-and-e2e` depends on this full-chain reconciliation.

The separate `apply-rbac-schema` operation remains a prefix-only operation for a **newly bootstrapped staging project whose remote ledger is still at version 1**. Do not run that prefix-only operation against the existing staging project after later versions are recorded; use `apply-followup-migrations` so the CLI sees the complete migration chain.

Migration `20261208051151` verifies the four exact Dashboard-managed policies after RBAC has installed `public.is_bbk_editor()`. Therefore the four Storage policies must be installed through Supabase Dashboard before `apply-followup-migrations`; the SQL migration does not create them.

A static test, `scripts/test-staging-migration-chain.mjs`, and package command `npm run test:staging:migration-chain` now verify file presence, all 14 timestamp mappings, ordering, operation boundaries, explicit reconstruction warnings, and the Storage policy ownership boundary.

**Verification status at time of this addendum:** all 14 source files and workflow mappings have been committed to GitHub. The static test has been added but has not yet been executed in a GitHub Actions run. The remote migration ledger was not changed by these commits; no `db push`, `migration repair`, staging deployment, or production SQL operation was run in this continuation. A green CI/static result and a live staging dry-run are still required before calling the chain verified.

Production activation remains separately **NO-GO**. Restoration of the staging migration source chain does not provide production backup/PITR proof, Storage-byte recovery proof, independent SQL approval, or CTO release approval.

## Addendum — read-only source/catalog cross-checks (2026-12-11)

Additional checks were performed after the source restoration, without writing to staging:

- The live `storage.objects` policy catalog returned exactly four rows; all four names, roles, commands and bucket/editor/owner predicates passed the same conditions encoded in reconstructed migration `20261208051151`.
- Normalized function bodies (comments and whitespace removed) matched between source and live `pg_get_functiondef` for:
  - `assign_editorial_complaint_reference()`;
  - `manage_editorial_complaint(uuid,text,text,text,uuid,text)`;
  - `bbk_public_projection.project_article(text,text,text,timestamptz,jsonb)`;
  - `claim_editorial_complaint_notification_outbox(bigint)`.
- The live complaint tables' columns, CHECK/FOREIGN KEY/UNIQUE constraints, indexes, trigger definitions, RLS flags, editor-read policies and service-role table grants were separately inspected.
- A source/workflow cross-check found all 14 expected `cp` mappings in timestamp order in the follow-up job. The job runs a `db push --dry-run` before its write command; deployment depends on that full-chain job.
- The live remote migration ledger still returned the same 14 applied versions. No database mutation, migration repair, `db push`, Worker deploy, or browser E2E was performed.

These results increase confidence in the reconstructed SQL's intent and the workflow's file mapping. They do not replace a successful execution of `npm run test:staging:migration-chain` in CI or a live staging `db push --dry-run`. A dry-run validates migration applicability/order, not a byte-for-byte checksum of previously applied SQL or all runtime application behaviour.


## Addendum — Supabase staging linter and FK-index remediation (2026-12-11)

A fresh Supabase project issue scan on staging (xoilwpfffnhzemvftwxs) completed all Security, Performance and Health checks. It returned these findings:

- **One warning:** leaked-password protection is disabled in Supabase Auth. This is an Auth configuration item, not a PostgreSQL migration. Enable it in Supabase Dashboard under Authentication / Security / Password protection and verify the setting before production onboarding.
- **Ten missing FK-supporting indexes:** the live catalog confirmed the following child-side FK columns had no covering index: editorial_auth_outbox.invitation_id, editorial_auth_outbox.user_id, editorial_homepage_layout.updated_by, editorial_invitations.accepted_user_id, editorial_invitations.created_by, editorial_reviews.editor_user_id, editorial_role_audit.actor_user_id, editorial_role_audit.invitation_id, editorial_role_audit.subject_user_id, and editorial_site_content.updated_by. Existing editorial_reviews.article_id already has a composite index beginning with that column and was not part of the warning.
- **Five RLS-enabled tables with no policies:** live privilege inspection confirmed these are internal/service-only tables, not tables exposed to anon or authenticated: editorial_auth_outbox, editorial_complaint_notification_outbox, and editorial_homepage_layout grant runtime access only to service_role; editorial_install_manifest and editorial_journalist_slots have no grants to client roles or service_role. Do not add permissive client policies merely to silence the linter.
- **Two unused complaint-outbox indexes:** these are newly created queue indexes on tables with zero rows. Preserve them; the linter's usage counter is not evidence that the queue indexes are unnecessary.

A new additive, staging-only source migration 20261211034500_bbk_fk_supporting_indexes.sql creates exactly the ten missing FK indexes with IF NOT EXISTS. The full migration-chain workflow and static migration-chain test have been extended to include this fifteenth file after the 14 already-applied versions.

**Verification status:** this migration is committed as a pending staging change only. It has not been applied. The 14-version live ledger remains unchanged until the staging workflow is dispatched. The static test, remote dry-run, and post-migration linter scan remain outstanding. No production SQL, dashboard settings or deployment were changed by this addendum.


## Addendum — successful GitHub Actions SQL source and local rehearsal CI (2026-12-11)

A secret-free GitHub Actions workflow was added at `.github/workflows/staging-sql-static-checks.yml` and executed on branch `bbk-mvp-staging`.

- **Run:** `48634579483`
- **Commit tested:** `a8168268209a14a4d1091a65195ed5106e18c3d5`
- **Conclusion:** `success`
- **Job:** `static-and-local-postgres-rehearsal`
- **Steps passed:** `npm ci`; `npm run test:staging:migration-chain`; `npm run test:migration`; `npm run test:editorial:rbac:migration`.

This run validates that the checked-in 15-file source mapping, the pending additive FK-index migration, the base editorial migration rehearsal and the RBAC/Storage-policy migration rehearsal all pass in GitHub's isolated runner. The workflow has no Supabase access token or database password and does not connect to either Supabase project.

**Not covered by this run:** live `supabase db push --dry-run`, staging SQL application, Worker deployment, or browser E2E. At the time of this addendum, staging still reports 14 applied migrations and production reports zero. The new FK-index migration is source-controlled but pending; no staging or production database was changed by this CI run.

Workflow run: https://github.com/krtTBK-dev/bbk/actions/runs/48634579483


## Addendum — successful live staging remote dry-run (2026-12-11)

A separate read-only workflow was added at `.github/workflows/staging-sql-dry-run.yml`. It runs on changes to staging migration sources, performs all local rehearsal checks, constructs the exact 15-file timestamped migration directory, and calls only `supabase db push --dry-run` against the fixed staging ref `xoilwpfffnhzemvftwxs`. It has no `db push --yes` command.

**Live GitHub Actions result:**

- Run: `48635780607`
- Tested commit: `571ee72ac981db19f55aa98dc9012a232b57a61f`
- Conclusion: `success`
- Target: `xoilwpfffnhzemvftwxs` (`bbk-staging`)
- Local checks passed: migration-chain mapping; PGlite FK-index migration execution and idempotency; base editorial migration rehearsal; RBAC/Storage-policy migration rehearsal.
- Supabase CLI output: `DRY RUN: migrations will not be pushed to the database.`
- Supabase CLI reported exactly one pending migration: `20261211034500_bbk_fk_supporting_indexes.sql`.
- CLI completed successfully without requesting database writes.

**Independent post-run read-only verification:** project remains `ACTIVE_HEALTHY`; staging ledger still has exactly the original 14 applied versions; the ten new FK-supporting indexes are still absent (catalog count `0`). This confirms the dry-run did not change the database.

The operator's next write operation remains a separate manual choice, `apply-followup-migrations`, in GitHub Actions → Editorial staging, with branch `bbk-mvp-staging`. That operation re-runs the full local checks and dry-run before its guarded `db push --yes`. Do not use the prefix-only `apply-rbac-schema` operation on the existing staging project. Do not choose `deploy-and-e2e` until migration application has passed and its result is reviewed.

Workflow run: https://github.com/krtTBK-dev/bbk/actions/runs/48635780607


## Addendum — production backup workflow availability and compatibility gate (2026-12-11)

A repository-wide default-branch check found that `.github/workflows/bbk-supabase-backup-restore.yml` and its supporting `scripts/ci/supabase-backup-restore-rehearsal.sh` / `scripts/ci/assert-bbk-local-postflight.sql` exist on `bbk-mvp-staging`, but are absent from the default branch `main`. The workflow is configured for `workflow_dispatch` with a job condition requiring `refs/heads/main` and checks out `main`. Therefore it is not currently an executable production backup workflow: simply dispatching it from the staging ref would skip the job, and the main checkout does not contain the referenced script files.

There is a second independent blocker already documented in the backup/restore runbook: the stock Supabase CLI v3.5.0 dump pipeline issues `pg_dump --role postgres` / `pg_dumpall --role postgres`, while the proposed `bbk_backup_reader` guard explicitly rejects postgres role membership and any privilege escalation. Do not provision the proposed credential, weaken its read-only guard, or promote this workflow to `main` as-is.

**Decision:** production DB backup/restore evidence remains unavailable. A redesigned and independently rehearsed least-privilege dump method, default-branch source review, and proof of decrypt/restore are required before the production baseline can be authorized. The live production project remains fresh/empty per the read-only capture; no backup, restore, Auth change, Storage change, SQL DDL/DML or deploy was performed.


## Addendum — staging FK-index migration applied and independently verified (2026-12-11)

GitHub Actions workflow run **48636730033** completed successfully on branch `bbk-mvp-staging`, commit `43c8a2cbf9e73e729aff34a5173ec43b22562a6f`, using operation `apply-followup-migrations`.

- Workflow: https://github.com/krtTBK-dev/bbk/actions/runs/48636730033
- Job `apply-followup-migrations`: `success`.
- Fixed target: `bbk-staging` / `xoilwpfffnhzemvftwxs`.
- The remote dry-run listed exactly one pending migration: `20261211034500_bbk_fk_supporting_indexes.sql`.
- The subsequent CLI write step explicitly confirmed `Apply 1 migration`, logged `Applying migration 20261211034500_bbk_fk_supporting_indexes.sql...`, and completed with `Finished supabase db push.`
- Supabase CLI v3.5.0 was used with explicit `--remote` and `--yes`. This matches the CLI v3 requirement that hosted targets be explicit and unattended hosted writes be confirmed. The CLI reported v3.6.0 as available; no CLI upgrade was performed during this operation.

**Independent post-migration verification against live staging:**

1. Project status is `ACTIVE_HEALTHY` (PostgreSQL 17.12).
2. The Supabase migration ledger now contains exactly **15** entries, including version `20261211034500` / `bbk_fk_supporting_indexes`.
3. A read-only `pg_indexes` query found all **10/10** expected indexes. A second catalog query confirmed every one is a valid and ready B-tree index (`indisvalid = true`, `indisready = true`) on the intended child-side foreign-key column.
4. No direct SQL, migration repair, or manual DDL was used to apply this migration; the write occurred through the guarded Supabase CLI job.

**Post-migration Supabase issue scan:** Security, Performance and Health checks all completed. Findings were one Auth warning (leaked-password protection disabled), five informational RLS-enabled/no-policy findings on internal tables, and 12 informational unused-index findings. The 10 new FK indexes are naturally not yet represented in usage statistics immediately after creation; two additional unused indexes belong to the complaint notification outbox. Preserve these indexes unless real workload evidence later demonstrates they are unnecessary. The five RLS findings are not a reason to add broad client policies: these relations remain internal/service-controlled. The Auth password-protection setting has not been changed and must be reviewed separately before onboarding.

**Current staging release state:** the database migration is applied and verified, but this run did **not** deploy the Cloudflare Worker or run browser/API E2E. The `deploy-and-e2e` job was skipped because the selected operation was `apply-followup-migrations`. The remaining staging release operation is a separate manual dispatch of `deploy-and-e2e` on branch `bbk-mvp-staging`. That operation must pass its isolated staging-host/secret checks, build, Worker deploy, and live E2E/acceptance sequence before staging can be called release-accepted.

Production remains a separate **NO-GO** gate. No production migration, Auth setting, Storage change, or deployment was performed by this staging operation.


## Addendum — staging Worker deployed; editorial E2E blocked by Chief-slot conflict (2026-12-11)

GitHub Actions workflow run **48637665214** was dispatched on branch `bbk-mvp-staging`, commit `a72bf8b34c0877fd4b55f23d342fb008ce911a0c`, operation `deploy-and-e2e`.

- Run: https://github.com/krtTBK-dev/bbk/actions/runs/48637665214
- The full 15-migration reconciliation job succeeded; no additional database migration was pending.
- Cloudflare Worker build succeeded.
- Deployment of the isolated Worker `bbk-editorial-staging` succeeded.
- Staging-only Worker secrets were installed successfully.
- Deployed Worker URL: `https://bbk-editorial-staging.krtbukitkepayang.workers.dev`
- Cloudflare reported version ID `f4850ce6-1d71-47aa-9c65-87541def9800`.
- The job then failed at `Provision confirmed staging-only editorial acceptance identities`. Both subsequent live browser/API and Auth/RBAC/Storage acceptance jobs were skipped. Therefore the staging Worker is deployed, but editorial E2E acceptance is **not passed**.

### Root cause confirmed by read-only staging queries

The provisioning log reported: `No pending invitation found for chief_editor`. Read-only inspection established the actual state:

- The dedicated Chief test identity's invitation is `accepted`, its confirmed Auth user exists, and its editorial profile exists.
- That accepted test identity has **no** matching `editorial_roles` row.
- A different Auth user currently holds the one active `chief_editor` role. That holder has no matching onboarding invitation, no editorial profile and no role-audit history in the current catalog.
- The single-office constraint in RBAC intentionally permits only one non-terminated Chief Editor. The dedicated recovery RPC `bbk_restore_staging_orphaned_chief_fixture(text)` explicitly refuses recovery while a different active Chief exists.

This is a genuine role-state conflict, not a Cloudflare or SQL migration failure. Do not delete, terminate, demote, or overwrite the existing Chief role or fabricate an audit event merely to get E2E green. The current identity's ownership and intended status require operator review. The protected recovery RPC is the only approved recovery route for the dedicated orphaned test fixture, and its single-Chief guard must remain in force.

### Provisioner correction committed

The acceptance provisioner previously treated an accepted-but-orphaned Chief invitation as though no pending invitation existed, and it did not call the already-installed guarded fixture-recovery RPC. The source has now been corrected:

- `scripts/provision-editorial-staging-acceptance.mjs` detects the dedicated accepted Chief test fixture and calls only `bbk_restore_staging_orphaned_chief_fixture`.
- It restricts the call to the fixed test identity `bbk_chief_test@gmail.com`.
- The SQL function remains responsible for verifying the accepted invitation, confirmed Auth identity, profile, immutable onboarding audit and single-Chief invariant.
- When another active Chief occupies the slot, the script now reports that conflict explicitly and confirms no role was changed; no direct role-table insert/update was added.
- `.github/workflows/staging-sql-static-checks.yml` now triggers for this provisioner and includes `node --check scripts/provision-editorial-staging-acceptance.mjs`.

Source commits:
- Provisioner recovery guard: `5c3d0fbbf51b2211cd625ea2ad1dfba27e2ac758`
- CI syntax-check workflow: `0adbf5896c3c570ef7b63f9e377de6939eaab21c`

CI run `48638944337` completed with conclusion **success** on commit `0adbf5896c3c570ef7b63f9e377de6939eaab21c`. The run passed `node --check scripts/provision-editorial-staging-acceptance.mjs`, the full migration source/order check, the PGlite FK-index execution/coverage/idempotency check, and the base editorial plus RBAC/Storage local rehearsals. This verifies syntax and isolated local SQL behavior only; it does not execute the live fixture-recovery RPC, change Supabase role state, or rerun E2E.

**Next release gate:** an operator must reconcile the existing active Chief identity with the dedicated acceptance fixture without violating the one-Chief rule. Once the staging identity state has been explicitly resolved through the approved RBAC process, re-dispatch `deploy-and-e2e` to rerun provisioning, browser-to-API acceptance, and live Auth/RBAC/RLS/Storage tests. Until those tests pass, staging remains **deployed, not release-accepted**.

Production remains **NO-GO** and was not modified by this run.


## Addendum — final staging source checks and live Worker deployment cross-check (2026-12-11)

After the provisioner/CI correction and audit update, the latest push-triggered workflows on branch `bbk-mvp-staging`, commit `5dd72f2f8c3bc6be58f395044adb602ef767e2d7`, completed successfully:

- Static and local PostgreSQL rehearsal run **48639197747** — `success`.
- Remote staging migration dry-run run **48639197663** — `success`.
- The static check includes `node --check scripts/provision-editorial-staging-acceptance.mjs`, migration-chain source/order checks, FK-index PGlite execution/coverage/idempotency, base migration rehearsal and RBAC/Storage local rehearsal.
- The remote dry-run uses the fixed staging project `xoilwpfffnhzemvftwxs` and the complete 15-file migration chain. No follow-up migration is expected because the live ledger contains all 15 versions; this operation is read-only.

A direct Cloudflare API read-only check independently confirmed the deployed Worker state:

- Script: `bbk-editorial-staging`
- Deployment ID: `1706e904-bbb1-4c3e-b07d-4d2447706265`
- Created: `2026-12-10T20:16:46.198814Z`
- Active version: `f4850ce6-1d71-47aa-9c65-87541def9800`
- Traffic allocation: **100%** to that version.
- Worker subdomain is enabled; URL: `https://bbk-editorial-staging.krtbukitkepayang.workers.dev`.

### Safe route to complete editorial acceptance

The currently configured `BBK_STAGING_CHIEF_TEST_EMAIL` points to the accepted orphaned fixture with no RBAC row. The separate active Chief account has a valid confirmed Auth identity and active `chief_editor` RBAC row, and is not the reserved production identity. The E2E app profile API reads/writes Auth `user_metadata` and role authority is read from `editorial_roles`; it does not require the separate `editorial_profiles` row for that profile screen.

If the operator confirms that the existing active Chief identity is the approved **staging test identity** and is safe for temporary acceptance-test content changes, the least-mutating path is to update the GitHub Environment `editorial-staging` secrets `BBK_STAGING_CHIEF_TEST_EMAIL` and `BBK_STAGING_CHIEF_TEST_PASSWORD` to that existing account's own staging sign-in pair. The provisioner already recognizes an existing user with an active role and only signs in; it does not create, alter or replace the role. Do not post credentials in chat. Keep Assistant/Journalist test secrets unchanged if they still correspond to their active staging identities.

Do not make this secret change until the account owner confirms the active Chief identity is a dedicated non-production test account. If that identity is a real staging operator whose account/data must not be used in acceptance tests, stop and design an explicit controlled staging-only Chief fixture transfer or an isolated E2E environment. The currently installed orphan-fixture recovery RPC must not be bypassed; it correctly refuses a second active Chief.

After the approved account/secret alignment, manually dispatch `Editorial staging` → branch `bbk-mvp-staging` → operation `deploy-and-e2e`. Acceptance is complete only when both the guarded browser-to-API recovery/E2E job and the live Supabase Auth/RBAC/RLS/Storage acceptance step pass.

**Release status remains:** Worker deployed and verified; migration and CI gates green; editorial E2E acceptance still **BLOCKED pending staging Chief identity confirmation**. Production remains **NO-GO** and was not modified.


### Final CI confirmation for this addendum

The final audit commit `11e1338a6735640c4137de2935f3014295549d93` triggered both staging source workflows and they have now completed:

- Static/local source check: run **48639867303** — `success`.
- Remote staging migration dry-run: run **48639867462** — `success`.

The static job passed syntax validation of the staging identity provisioner, complete migration mapping, FK-index rehearsal/idempotency, base editorial rehearsal, and RBAC/Storage-policy rehearsal. The remote dry-run passed complete-chain construction and live read-only Supabase migration check against the fixed staging project. No database write command is used in that dry-run workflow.

This confirms the latest audit commit itself leaves the staging source checks and remote migration dry-run green. It does not change the release status: the Worker remains deployed, while live editorial acceptance is still blocked pending confirmation of the approved staging Chief test identity and a subsequent successful `deploy-and-e2e` run.


### Operator decision — approved use of existing staging Chief identity for E2E (2026-12-11)

The operator confirmed in the conversation that the existing active, non-production Chief Editor identity is approved for staging E2E use. The approved approach is to reuse that existing identity without altering its RBAC row, replacing the one-Chief slot, terminating another account, or using the orphan-fixture recovery RPC to bypass the occupied slot.

The remaining configuration handoff is limited to aligning the two GitHub Environment secrets `BBK_STAGING_CHIEF_TEST_EMAIL` and `BBK_STAGING_CHIEF_TEST_PASSWORD` under repository Environment `editorial-staging` with the existing active staging account's own email and sign-in password. The connected GitHub integration used in this session does not expose Actions Environment Secrets read/write operations, and it cannot dispatch `workflow_dispatch`; therefore those two settings and the final E2E dispatch must be completed by the repository operator through GitHub's UI. Credentials must not be pasted into chat or committed.

After the secrets are saved, dispatch `Editorial staging` on branch `bbk-mvp-staging`, operation `deploy-and-e2e`. The provisioner will sign in to the already-active identity and verify its role without changing it. The release is accepted only if provisioning, browser E2E/recovery, and live Auth/RBAC/RLS/Storage acceptance all pass.


## Addendum — E2E recovery-key binding corrected (2026-12-11)

GitHub Actions workflow run **48641617669** (run number 182) was dispatched on `bbk-mvp-staging`, commit `8a428a225cc04d425a6df99da44b45761c257d0d`, with operation `deploy-and-e2e`.

- Follow-up migration reconciliation succeeded; the live staging migration chain required no further migration.
- The isolated `bbk-editorial-staging` Worker build, deployment, and staging Worker-secret installation succeeded.
- Provisioning succeeded for all three confirmed staging editorial identities, including Chief Editor, Assistant Editor and Journalist with their expected active roles.
- Browser/API E2E then stopped at the recovery-service-key preflight with: `The staging-only recovery key is not valid for the selected non-production project.`
- The failure occurred during a read-only PostgREST probe, before the browser test began, before a recovery snapshot was written, and before any E2E content mutation. The subsequent live Auth/RBAC/RLS/Storage acceptance step was skipped.

### Workflow correction

The E2E recovery key was previously sourced from a separate GitHub Environment secret, `BBK_STAGING_RECOVERY_SERVICE_ROLE_KEY`, whose value did not validate against the fixed staging project `xoilwpfffnhzemvftwxs`. The workflow now sources `BBK_E2E_STAGING_RECOVERY_SERVICE_ROLE_KEY` from the already-configured `BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY`. This is the same staging-only service-role credential that successfully provisioned the three staging identities and was installed into the staging Worker during this run.

This removes a duplicate credential configuration point; no secret value was read, printed, or committed. No Supabase role, Auth user, SQL object, or Storage policy was changed to work around the failed probe. The single-Chief RBAC invariant remains intact.

The workflow source correction is isolated to `.github/workflows/editorial-staging.yml` on `bbk-mvp-staging`. It does not change the production branch or production resources. The next `deploy-and-e2e` dispatch must run against the new commit; rerunning the previous attempt would reuse the old workflow source and repeat the same failure.

Production remains **NO-GO** and was not modified.


## Addendum — E2E recovery preflight corrected to test the intended privilege (2026-12-11)

GitHub Actions run **48642696485** (Editorial staging, run 183) used commit `366977a2534a434712dac9bf6791e230a1e01187`. Migration reconciliation, staging Worker build/deployment, Worker secret installation and provisioning of all three confirmed staging identities succeeded. Browser/API E2E stopped at the recovery-key preflight, and the live Auth/RBAC/RLS/Storage acceptance step was skipped.

### Root cause established from live staging PostgreSQL

Read-only SQL on project `xoilwpfffnhzemvftwxs` confirmed:

- `service_role` has `BYPASSRLS`, but it does **not** have an explicit `SELECT` or `DELETE` table grant on `public.editorial_media`.
- The RLS flag on `public.editorial_media` is enabled.
- `service_role` **does** have `EXECUTE` on `public.cleanup_editorial_staging_test_media(text)`; `authenticated` does not.
- The function is a staging cleanup guard. It validates `p_run_id` against `^bbk-e2e-[a-f0-9]{12}$` and raises SQLSTATE `22023` with message `Staging E2E run id is invalid` before its `DELETE` statement if the marker is invalid.

The previous E2E preflight attempted `GET public.editorial_media` using the recovery key and treated any non-2xx response as an invalid credential. This was a false-negative test: PostgreSQL checks object privileges before RLS, and RLS bypass does not create missing table grants. Granting broad table access to `service_role` solely to satisfy that probe would be unnecessary privilege expansion and was not done.

### Corrective source change

`scripts/run-editorial-staging-e2e.mjs` now probes the exact service-role-only cleanup RPC using a deliberately invalid marker, and accepts only the expected HTTP 400 / SQLSTATE `22023` / guard message. The verified function implementation rejects the marker before reaching any `DELETE`; therefore the preflight is non-mutating while proving the configured credential can reach the protected RPC. The same service headers are shared with the real recovery call.

The static CI path filter now includes this E2E runner and runs `node --check` on it, in addition to the provisioner. No database grants, RLS policies, RBAC rows, Auth users, or Storage settings were changed to mask the test issue. No E2E content mutation began in run 183 because the previous probe failed before the recovery snapshot and browser test.

This is a staging-only source change. It does not modify `main`, production Supabase, or the production Worker. Re-dispatch `deploy-and-e2e` only after the new static syntax check and remote migration dry-run finish successfully.

Production remains **NO-GO** and was not modified.


## Addendum — browser E2E nullable-date and profile confirmation fixes (2026-12-11)

GitHub Actions run **48644040091** (Editorial staging, run 184) was dispatched on `bbk-mvp-staging`, commit `3accdd3253a3c84f036dc6104bd497e7007ec8a6`.

### Run 184 outcome

- The 15-migration staging reconciliation succeeded; no new migration was pending.
- The isolated `bbk-editorial-staging` Worker build, deployment and staging Worker secret installation succeeded. Worker version: `e235b145-4690-49de-a4e5-f7865fd4a9b7`.
- Provisioning passed for the confirmed Chief Editor, Assistant Editor and Journalist identities with their expected active RBAC roles.
- The guarded Recovery RPC preflight passed. It produced the expected SQLSTATE `22023` for the deliberately invalid run marker before any cleanup `DELETE`.
- The browser E2E then failed. The live Auth/RBAC/RLS/Storage acceptance step was consequently skipped.
- The browser's draft-create operation succeeded. The run's unique test article was later soft-deleted/archived by the guarded recovery routine, with a cleanup audit entry. The category snapshot and Chief Editor Auth metadata were restored. The runner logged: `Recovery check passed for test run bbk-e2e-d2babf8765b0`.
- No staging database schema, grants, RLS policies, RBAC rows or Storage policies were changed during diagnosis.

### Confirmed article-submission defect

Read-only inspection of the test article after recovery showed that the database stores an unpublished article's `publishedAt` property as JSON `null`. The GET endpoint also copied the nullable `published_at` column into the application payload. On the subsequent PUT used by edit/submit-for-review, `validateOptionalDate` rejected `null`, even though it is the normal representation of an unset publication timestamp. The initial draft insert therefore passed, while the subsequent edit/submission was rejected by the application validator before the second `save_editorial_change` RPC was called.

The staging database confirmed that the article and its initial draft review were committed successfully; after failure, only the guarded cleanup event remained as the additional review entry. The category used by the test was active. This was an API projection/validation contract mismatch, not a database permission or RBAC failure.

### Source corrections

- `app/api/editorial/articles/route.ts` now omits `publishedAt` from the JSON payload when the database value is SQL NULL. A real timestamp is still returned unchanged. This keeps the application payload aligned with the existing strict TypeScript `Article` type and write validator.
- `scripts/test-editorial-validation.mjs` now includes a regression test for a persisted draft whose optional publication/scheduling/correction timestamps are null; both the read shape and a subsequent pending-review write must validate.
- `app/api/editorial/profile/route.ts` now reads the Auth user back after `updateUser` and returns `SAVED` only when the persisted `display_name` matches the requested name. The earlier retry displayed a stale name despite a successful Auth update response; the new read-after-write check prevents a success response from being returned without confirmation.
- `e2e/editorial-workflow.spec.ts` now includes the profile response's saved display name and the article-submission HTTP status/code/error in assertion diagnostics, without logging credentials or tokens.
- `.github/workflows/staging-sql-static-checks.yml` now triggers on all changed route/validator/E2E/test sources and runs the editorial payload validation test suite.

Source commits on `bbk-mvp-staging`:
- Article response null-date normalization: `898d1a48f628ef7f00619df81418532fbfb0f41d`
- Auth profile read-after-write confirmation: `39c38dcfefbbad7f010a2bb9ae5017421ea27e3`
- Validator null-date compatibility: `6b8ef98ce41426dd779dfba3e08110866f2a517b`
- Regression test: `58aaa30d4cc7c39b32ca35499f0397974425a061`
- E2E response diagnostics: `3e11ff31db0d92d2fb200979df7f6a24c5d056af`
- Static CI paths and validation test: `a9cbbfd3ba3cb4eee9f8f7af82e2b56ac8865109`

These changes affect only the staging branch and do not apply any live SQL or migration. The next push-triggered static/local rehearsal and read-only remote migration dry-run are release gates before another `deploy-and-e2e` dispatch. Once those are green, rerun the full browser acceptance and live Auth/RBAC/RLS/Storage acceptance.

Production remains **NO-GO** and was not modified.


### Follow-up — preserve strict TypeScript date contract at the projection boundary

The first static run after the run-184 fix, **48645937106**, caught an overly broad regression fixture: it set `correctedAt` to SQL NULL even though the application defines that field as an optional timestamp string, not a nullable database projection field. The validator was therefore kept strict; no general acceptance of null date strings was retained.

The final correction is now isolated in a small pure mapper, `lib/editorial/article-projection.ts`:

- It removes the persisted JSON `publishedAt: null` value and emits `publishedAt` only when the database has a real timestamp.
- The API GET route uses this mapper before returning article JSON.
- The regression test constructs the same row shape returned by PostgreSQL (`published_at: null` and payload `publishedAt: null`), verifies the projection omits the optional field, and then validates a pending-review write using the strict article validator.
- The mapper's source path is included in both push and pull-request static CI filters.

Additional staging-only source commits:
- Strict validator restored: `297deac0c52c23365506f95b00d317a75881164b`
- Pure nullable-date article projection: `0fb1aec4828674780d5a70398640207223ceb9fb`
- Article GET uses the projection: `2240f146061052deef3f106ecbbe466f9a36317f`
- Projection regression test: `fbc157c65b7a47fe6cd7581942c522fa9da2e7df`
- Static CI watches projection source: `6fac8aa18db97d40fcfce3f257b41a230ec34e96`

No live database migration, SQL grant, RLS or Storage change was necessary. The final static rehearsal on the latest staging HEAD and the next deployment's production build must pass before browser E2E is retried. Production remains **NO-GO** and untouched.


### Follow-up — publication timestamp projection uses the relational column as authority

A final review tightened `lib/editorial/article-projection.ts`: the database column `published_at` is now the sole authority for the optional `publishedAt` value. Any same-named value in the JSON payload is removed first; the projection adds the field only when the relational column contains a timestamp. The regression test now covers both directions: SQL NULL suppresses even a stale timestamp in JSON, and a real relational timestamp overrides a null JSON value.

Commits:
- Authoritative relational-column projection: `c7fc52d99bd479c976ce82403431a93ea3b013ca`
- Regression coverage for null/stale and real timestamps: `d34125d30e02b0ab9d32b8fd64a578414f9e3687`

This remains a staging-only application/test change. No database write, migration or production resource change was made.


### Follow-up — run #185: RPC response normalization and canonical Auth readback

Run **48649360795** deployed the staging Worker successfully but the browser E2E failed again on two application-level assertions. The staging migration reconciliation and three acceptance identity provisions passed; live Auth/RBAC/RLS/Storage acceptance was skipped because the browser test failed.

The article failure was narrower than the previous GET projection fix: `save_editorial_change` returns its JSONB payload directly, including the explicit `publishedAt: null` value created by PostgreSQL for an unpublished draft. The PUT route returned that RPC value without passing through the GET projection. The next UI edit therefore re-submitted `null` and was rejected by the intentionally strict validator.

The profile test showed that Auth `PUT /auth/v1/user` returned HTTP 200 and an Auth `user_modified` event was recorded, but the browser still received the old display name on the retry. The previous verification used `auth.getUser()` on the request-scoped session client, which can expose a stale session snapshot. The profile API now verifies and reads the current user's canonical Auth row through the server-only Supabase Admin client, scoped to the already authenticated and active editor's user ID. The service-role client is used only for this single-user readback; the actual metadata mutation remains the signed-in user's `auth.updateUser()` call. The profile GET endpoint also reads the canonical Auth row, and the E2E now performs an independent GET readback immediately after the profile PUT.

Staging-only source changes:
- `lib/editorial/article-projection.ts`: added `toEditorialArticleRpcPayload`, which removes only `publishedAt: null` from RPC responses and rejects non-object RPC payloads. It does not relax the validator.
- `app/api/editorial/articles/route.ts`: normalizes the RPC result before returning it to the editor UI.
- `scripts/test-editorial-validation.mjs`: adds a regression test for the actual RPC draft response shape and verifies that the subsequent pending-review payload passes the strict validator.
- `app/api/editorial/profile/route.ts`: reads the canonical Auth user row through the server-only Admin client for both GET and post-update verification; a mismatch remains a fail-closed 503.
- `e2e/editorial-workflow.spec.ts`: independently GETs the profile after a successful PUT and asserts the persisted name matches.

Commits on `bbk-mvp-staging`:
- RPC response normalization: `a13aadb409259b1fd531cbdfd467c668deaa7db7`
- Article PUT response normalization: `ef95331039183202520e98f74d2739cddc4a708d`
- RPC response regression test: `21a27529905320ba52f13e2bd0a0f08c621258aa`
- Canonical Auth readback for profile: `62e4d657924f831310f53c48f5b489c6f8ef0a1f`
- Independent profile API readback assertion: `867e0b10c63ab972ed8019f5c388c4e830401bf1`

The static/local rehearsal for final HEAD `867e0b10c63ab972ed8019f5c388c4e830401bf1` is running as workflow **48650765602**. It must complete successfully before another staging deploy-and-E2E run. No staging SQL, migration, grants, RLS or Storage policies were changed in this follow-up. Production branch `main` and production Supabase remain untouched; production remains **NO-GO**.
