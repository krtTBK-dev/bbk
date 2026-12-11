# Runbook: BBK application-schema backup and local restore rehearsal

**Status: backup/restore implementation and Local Stack rehearsal tested; production-origin backup has not yet been run. Production remains NO-GO.**

Workflow:
- `.github/workflows/bbk-supabase-backup-restore.yml`
- `scripts/ci/supabase-backup-restore-rehearsal.sh`
- `supabase/ops/bbk-backup-reader-provision.sql`
- `scripts/ci/assert-bbk-backup-reader.sql`
- `scripts/ci/test-readonly-pg-dump-rehearsal.sh`

The live Supabase organization is on the **Free** plan (verified through the connected Supabase organization record on 10 December 2026). Supabase confirms that Free projects do not receive automatic daily database backups; manual CLI exports remain available. The plan also does not include managed automatic backups/PITR. Sources: [Free-plan backup FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups), [Database Backups](https://supabase.com/docs/guides/platform/backups).

This is deliberately an **application-schema logical backup**, not a full Supabase project backup. It is designed for BBK's pre-launch state and is a **one-time pre-baseline release gate**, not a continuous production disaster-recovery system. Run it before `0001_bbk_editorial_production_baseline.sql`; it restores the pre-baseline app schema and rehearses that baseline on Local Stack. The current script fails closed if it detects any Auth users, any Storage bucket, any Storage object or PostgreSQL large objects. After the baseline creates `newsroom-media`, this exact workflow is no longer an eligible recovery path; a separate post-baseline database-and-Storage backup design is required before future content/media writes. It does not back up Auth users, Storage buckets/objects, global database roles, project secrets, OAuth provider configuration, Edge Functions, DNS or Cloudflare configuration.

The workflow is manual-only, restricted to `main`, and requires a fixed confirmation string, a change reference and the `bbk-backup-restore-approval` GitHub Environment. PR #6 was merged to `main` as commit `ae8d3a9e3099c6daca62bc4001bdf8241eca79ee`; it adds only the manual `workflow_dispatch` file and pins the operations source to tested commit `08d8314f94e72bb22efc34f8f22f7a0538ba60da`. It has no push, pull-request or schedule trigger, and the merge did not run the backup. The manual workflow is now available on the default branch, but remains undispatched until the protected Environment, reviewer, role password/DB URI and age recipient are configured. A backup run does not authorize production migration or deployment.

## Why the backup method changed

The earlier design used `supabase db dump`. Supabase CLI 3.5.0 constructs its dump commands with `--role postgres`, which makes PostgreSQL execute `SET ROLE postgres`. That contradicts the intended least-privilege login and would require membership or escalation to the PostgreSQL administrative role. That route is removed.

The replacement uses a pinned PostgreSQL 17.12 `pg_dump` client directly, with an explicit allowlist of BBK application schemas:

- `public`
- `bbk_internal`
- `bbk_public_projection`

No `--role` flag is passed. The connection principal has `BYPASSRLS` so `pg_dump` cannot silently produce an incomplete snapshot from RLS-filtered rows, but it is not a superuser and has no write, create, ownership, replication or role-membership privileges. Every remote libpq transaction is forced to read-only through `PGOPTIONS=-c default_transaction_read_only=on`. The local test verifies that this principal can read RLS-protected rows, cannot INSERT, and cannot `SET ROLE postgres`.

**BYPASSRLS is a controlled read privilege, not an admin shortcut.** It is necessary for complete logical reads from tables protected by RLS. It must be paired with explicit SELECT grants only, no write privileges, no schema CREATE, no owned objects, no membership and the read-only transaction setting. Protect the database password as a high-value secret.

## One-time DB principal provisioning

The SQL file `supabase/ops/bbk-backup-reader-provision.sql` is an operator-run script, not a migration and not part of the backup workflow. It was executed on production on 11 December 2026 as `postgres`; postflight confirms `bbk_backup_reader` exists as `NOLOGIN`, no password, no memberships, no write/CREATE/ownership privileges, and no migration history was added. Do not rerun it: it intentionally fails closed if the role or helper already exists.

After a written CTO/DBA approval:
1. Run `supabase/ops/bbk-backup-reader-provision.sql` once in the Supabase SQL Editor as the database administrator. It creates `bbk_backup_reader` as `NOLOGIN`, with no password. It must remain unable to connect at this stage.
2. From an approved administrator workstation, open an interactive TLS `psql` session to the same database. Do not put the administrator password in a shell argument or command history.
3. In that interactive `psql` session, run `\password bbk_backup_reader`. Enter and confirm a unique, high-entropy password at the hidden prompts. Then run `ALTER ROLE bbk_backup_reader LOGIN;`. The role becomes usable only after this deliberate second step. The production role currently remains NOLOGIN; this step has not been performed.
4. Store the resulting Session Pooler URI only as the GitHub Environment secret `BBK_SUPABASE_DB_URL`. Do not commit or print the password/URI. The backup workflow remains manual-only and requires a separate reviewer approval.
5. The URI must use the session pooler, database `postgres`, port `5432`, TLS (`sslmode=require` or `verify-full`) and username `bbk_backup_reader.mplzoqudbzrevhehghbc`.

The provisioned role has `NOLOGIN NOINHERIT BYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`, no role memberships and no write, schema-create or ownership rights. It has SELECT only on BBK application schemas/tables/sequences and no direct USAGE/SELECT on managed `auth` or `storage` schemas. `bbk_internal.bbk_backup_platform_inventory()` is a postgres-owned SECURITY DEFINER helper that returns only four exact counts. The companion `bbk_internal.bbk_backup_storage_policy_ready()` is a postgres-owned SECURITY DEFINER helper that returns only a boolean and dynamically calls `public.bbk_storage_policy_ready()` once the app baseline exists; before that it returns false. Both are fixed to `search_path=pg_catalog`, executable only by `bbk_backup_reader`, and rejected for anon/authenticated/service_role. The production helper inventory was provisioned and verified; the Storage-readiness companion delta script is `supabase/ops/bbk-backup-reader-storage-policy-readiness.sql`. No membership in `supabase_auth_admin` or `supabase_storage_admin` is granted. Default SELECT privileges are scoped only to BBK application schemas.

The role is deliberately created as NOLOGIN with no password. Only the separate interactive `\password` + `ALTER ROLE ... LOGIN` operation activates a connection credential. The shared live-session guard requires `rolcanlogin=true`, `default_transaction_read_only=on`, BYPASSRLS, no memberships and no write capabilities.

A read-only production catalog check on 10 December 2026 verified that role `postgres` is not a superuser but has both `CREATEROLE` and `BYPASSRLS`, and grant-option SELECT on `auth.users`, `storage.buckets` and `storage.objects`. PostgreSQL 17 permits `CREATE ROLE ... BYPASSRLS` when the executing role already has `BYPASSRLS`; `CREATEROLE` alone is insufficient. Its `ALTER ROLE` rules likewise allow a non-superuser CREATEROLE role to set BYPASSRLS only when it already has that attribute. Sources: [PostgreSQL 17 CREATE ROLE](https://www.postgresql.org/docs/17/sql-createrole.html) and [ALTER ROLE](https://www.postgresql.org/docs/17/sql-alterrole.html). The new disposable CI regression adds a positive control for non-superuser `CREATEROLE+BYPASSRLS` creating a non-superuser BYPASSRLS child, and a negative control proving `CREATEROLE` without BYPASSRLS cannot do so. This validates the role-attribute rule locally; the production provisioning SQL has not been executed and still requires operator approval. No membership in `supabase_auth_admin` or `supabase_storage_admin` is needed or granted.

Do not grant membership in `postgres`, `service_role`, `pg_read_all_data` or any other role. Do not grant INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, CREATE, ownership or SECURITY DEFINER application-function execution. The shared guard rejects any such drift.

## Data scope and fail-closed rule

The live production project was checked read-only on 10 December 2026:
- `auth.users`: 0
- `storage.buckets`: 0
- `storage.objects`: 0
- PostgreSQL large objects: 0
- BBK application schemas: not yet installed

The backup script counts these objects using the BYPASSRLS principal. This avoids the earlier defect where an ordinary read-only role could see a false zero because Storage RLS filtered every row.

Before any dump, the workflow requires all four counts to be exactly zero. If any Auth user, bucket, Storage object or large object exists, the run stops before creating a dump. In that state, this application-only backup is not accepted as a full recovery point.

A separate Storage object backup/restore implementation is still required before the project stores any media. It must enumerate bucket metadata and every object through an approved Storage administration path, download bytes, preserve MIME/cache metadata, calculate checksums, encrypt the files, restore them to a disposable local Storage service, and compare the restored inventory and checksums. The current workflow does not implement that path.

## What the workflow does

1. Checks the fixed project ref and URI shape; it never prints the URI.
2. Verifies the backup principal's role flags, no memberships, no write privileges, no schema CREATE, and no direct EXECUTE on application SECURITY DEFINER functions.
3. Captures an application-schema catalog fingerprint, the exact Auth/Storage/large-object counts, the `ensure_rls` function/event-trigger fingerprint and extension inventory.
4. Stops before dump if any managed data count is nonzero.
5. Uses Docker image `postgres:17.12-bookworm` to run `pg_dump` without `--role`, restricted to the three BBK application schemas. The test-only PostgreSQL rehearsal sets the role LOGIN in its disposable Local Stack; production activation remains a separate operator action.
6. Repeats the catalog audit; any drift during the dump fails the run.
7. Prepares a portable restore dump before restore. Supabase's pg_dump output can include `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin` (and other managed owners). Those are platform-owned defaults, not BBK application ACLs, and a database operator must not join those platform roles just to replay them. `scripts/ci/prepare-local-restore-dump.py` keeps every `postgres`-owned default ACL, removes only the explicit platform owners `supabase_admin`, `supabase_auth_admin` and `supabase_storage_admin`, and rejects unknown or multiline owner statements. The original raw dump stays temporary; the portable SQL (plus its SHA-256) is what gets encrypted. It then restores that file into the disposable Supabase Local Stack, keeping the managed local Auth/Storage/extension schemas and re-establishing the reviewed `ensure_rls` event trigger locally.
8. Compares the restored application catalog with the source fingerprint.
9. Applies the current production baseline and the five Storage policy definitions to the local stack only, then runs the native postflight.
10. Encrypts the logical dump and safe metadata with `age`; only ciphertext, ciphertext checksum and a status summary are uploaded.

The dump does not contain global role passwords or credentials. The no-login local role is only a restore-time placeholder for ACL/default-privilege statements; it has no password and cannot connect.

The backup-reader EXECUTE guard applies to BBK application `SECURITY DEFINER` functions in `public`, `bbk_internal` and `bbk_public_projection`. It does not rewrite ACLs on Supabase-managed Auth/Storage functions. A production catalog inspection on 10 December 2026 found the Storage `SECURITY DEFINER` helpers owned by `supabase_storage_admin`; one helper is executable only by `service_role`, while the others are not executable by `anon` or `authenticated`. Because `bbk_backup_reader` has no role memberships and no direct platform-function grants, the application backup role does not acquire the `service_role` privilege. Supabase-managed function ACLs remain under platform ownership; the provisioning script does not change them.

## GitHub Environment configuration

Repository Settings → Environments → create `bbk-backup-restore-approval`.

Required:
- Required reviewer(s) appointed by the CTO/operations owner.
- Prevent self-review enabled.
- Deployment branch restricted to `main`.
- Environment secret `BBK_REHEARSAL_GATE` = `BBK-CTO-APPROVED-ENVIRONMENT`.
- Environment secret `BBK_SUPABASE_DB_URL` = the URI described above.
- Environment variable `BBK_PROJECT_REF` = `mplzoqudbzrevhehghbc`.
- Environment variable `BBK_BACKUP_AGE_RECIPIENT` = approved public age recipient.

Repository secret configuration and Environment reviewers have not been verified through the GitHub connector. Do not assume they exist because the workflow refers to the Environment.

The workflow installs Supabase CLI 3.5.0 for starting/stopping Local Stack and installs `age`, `psql` and Docker. The logical dump itself is performed by the pinned PostgreSQL 17.12 image.

## Encryption, retention and recovery

The private age identity must be generated and held outside GitHub Actions by the approved custodian. Only the public recipient belongs in the GitHub Environment. The runner never receives the private identity.

The artifact retention is seven days. This is a short-lived transfer/evidence mechanism, not a long-term disaster-recovery vault. The custodian must download the ciphertext to an approved encrypted host, verify the ciphertext SHA-256, decrypt it offline, verify the internal `SHA256SUMS`, and perform an independent restore test before calling the file a tested backup. A ciphertext-created status alone does not prove it can be decrypted.

## Manual dispatch

Only after a CTO/DBA approval for this read-only operation and after the principal, Environment secrets, age recipient and reviewers have been configured:

1. GitHub Actions → **BBK manual Supabase backup and local restore rehearsal**.
2. Select branch `main`.
3. Enter exactly `BBK-READONLY-BACKUP-LOCAL-RESTORE`.
4. Supply the change reference.
5. Obtain Environment reviewer approval.
6. Check every status; any fail-closed result is a NO-GO.
7. Have the key custodian verify checksum/decryption offline.

This workflow does not apply production SQL, modify Auth/Storage, or deploy the Cloudflare Worker.

- Post-baseline media backup is handled separately by `.github/workflows/bbk-storage-backup-restore.yml` and `scripts/ci/run-bbk-storage-backup-restore.sh`. It remains on the production-candidate branch, not `main`, and has not been dispatched. It now fails closed unless `bbk_internal.bbk_backup_storage_policy_ready()` returns true, which requires the exact five-policy set and rejects a sixth permissive policy. It still requires its own GitHub Environment, production Auth backup identity, backup-reader credential, ciphertext custody, offline decryption and independent retention. See `supabase/PRODUCTION-ACTIVATION-RUNBOOK.md` section 13.

## Current evidence and blockers

- Latest complete local rehearsal CI passed on GitHub Actions run [48591546856](https://github.com/krtTBK-dev/bbk/actions/runs/48591546856), tested head `722204e`. It passed native Supabase Local Stack baseline + five local Storage policies + readiness, list-only media backup identity and media backup/restore SHA-256 round-trip, PostgreSQL 17.12 dump/restore regression, PGlite, 14/2/11 importer, outbox/cron and TypeScript.
- PostgreSQL 17 role-attribute regression passed: a non-superuser with `CREATEROLE+BYPASSRLS` can create a child role with BYPASSRLS; a CREATEROLE role without BYPASSRLS cannot. Production role attributes were checked read-only and match the positive case; this test did not modify production.
- The PostgreSQL 17.12 dump/restore regression uses disposable synthetic rows. It verifies RLS reads, denied INSERT/SET ROLE, portable default-ACL filtering, restore of schema/data/ACL/RLS trigger and future public/private defaults. It is not a dump from production and does not prove offline decryption.
- The production backup principal has been created in NOLOGIN state. No production password, login activation, database URI secret or GitHub Environment secret has been provisioned.
- The manual backup workflow has **not** been dispatched against production. No production dump, encrypted production artifact, offline decryption or production-origin restore has been performed.
- The backup workflow is a one-time **pre-baseline** gate and fails closed if it sees any Auth user, Storage bucket/object or PostgreSQL large object. It is not a continuous post-launch backup system.
- Storage object bytes, Auth state beyond the zero-user gate, project-level Auth settings, Edge Functions, secrets, DNS and Cloudflare configuration are not covered.
- The workflow-dispatch file is now on `main` through PR #6 commit `ae8d3a9`; it is manual-only and pinned to `08d8314`. It has not been dispatched. GitHub Environment reviewer/secrets/variables still require manual setup.
- No production SQL, Auth configuration, Storage policy, Worker or main branch has been changed.

## Technical references

- [Supabase CLI db dump](https://supabase.com/docs/reference/cli/supabase-db-dump) — managed schemas are excluded by the CLI.
- [Supabase backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) — logical backup workflow and limitations.
- [PostgreSQL 17 pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) — schema selection, role behaviour and row-security handling.
- [Supabase permissions](https://supabase.com/docs/guides/platform/permissions) — ownership of platform-managed Auth/Storage schemas.
- [GitHub deployment environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) — reviewers and environment secrets.
