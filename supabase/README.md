# BBK editorial backend — audit and release gate

## Status: NOT LIVE / DO NOT DEPLOY

The live Supabase project `mplzoqudbzrevhehghbc` was inspected read-only for this task:

- `public` has no BBK tables or views.
- Supabase migration history is empty.
- `auth.users` contains zero accounts; the official Editor account and role do not exist.
- No BBK Storage bucket exists.
- Supabase Auth has public signup disabled, but `site_url` is still `http://localhost:3000` and `uri_allow_list` is empty. Password reset/production callbacks are therefore not configured.
- Consequently, no real sign-in, editorial persistence, public cross-device read, upload, or publish flow can currently pass against the live project.

No migration, account, role, bucket, site URL, redirect, domain, or deployment was changed in this task.

## Read-only production audit (2026-12-05)

Checked against the connected Supabase project `mplzoqudbzrevhehghbc`; no writes were issued. The project is healthy, Auth signup is disabled, migration history is empty, `public` has no relations, `auth.users` has zero rows, and there are zero Storage buckets. Production Auth still points at `http://localhost:3000` with an empty redirect allow-list. The existing `public` schema ACL grants USAGE but not CREATE to API roles; however, default ACLs for `postgres`-created functions/tables/sequences broadly grant `anon`, `authenticated`, and `service_role`. Any migration must explicitly revoke on every object it creates before narrow grants. No source code can pass the real login-to-publish test while these prerequisites are absent.

## Migration inventory and safety

`supabase/migrations/` is deliberately empty. The former `0001_initial_schema.sql` was moved intact to `candidates/0001_legacy_initial_schema_not_for_live.sql`: it defines a different legacy schema and must not be applied to this project. `0002_security_remediation_candidate.sql` assumes that legacy schema and role model; it is not appropriate for the empty live database and must not be run.

`candidates/0003_editorial_backend_candidate.sql` is an earlier design review artifact, not approved for execution. It uses a broad JSON payload view and must not be treated as the production migration.

`candidates/0004_editorial_baseline_hardened.sql` is the current fresh-baseline proposal. It is outside the CLI migration directory and has **not** been executed. It creates a minimal editorial roles/articles/reviews/media schema, enables RLS, explicitly revokes the live project's observed broad object defaults on each created object, grants only the required table/function/view privileges, restricts the role to one chief editor and an exact normalized email, and exposes a fixed allow-list public article view. It has no public bootstrap RPC. Before execution it still requires independent PostgreSQL/Supabase review, syntax validation on a disposable staging project, approval, and a recorded migration/versioning plan. This file is a candidate, not a security certification.

Read-through of all 153 lines on 2026-12-05: transaction boundaries, relation order/FKs, table grants, RLS policies, `SECURITY DEFINER` helper (fixed `search_path`, qualified relations), role cardinality/email check, and public allow-list view were reviewed against the live empty schema and observed broad default ACLs. The source parser accepted 30 SQL statements; this is only syntax validation. Before approval, additionally verify the public classification of `sources`, `recordMeta`, and `imageSourceUrl`; confirm the executing migration owner is `postgres` (needed for view/function ownership and the intended RLS behavior); test grants and anonymous/editor policies with disposable roles; and test PostgREST schema exposure on staging. No migration, account, role, bucket, or Auth redirect was changed.

The legacy 0001 and 0002 files are retained for audit history only. Do not restore them to `supabase/migrations/` or run `supabase db push` until a complete migration chain is approved.

## Account and Auth prerequisites

Only `krtbukitkepayang@gmail.com` is allowed by the application server checks. Signup is disabled in the live Supabase Auth settings, but no account exists. After the migration has passed staging review, the operator must configure the production Site URL and exact redirect allow-list, create and verify the official account out-of-band, confirm its identity, and grant its UUID the single `chief_editor` role through a trusted SQL console. Never grant this role from browser code or a public RPC. Do not use a demo account.

## Current implementation boundary

The repository contains SSR Auth actions and server-gated article/media/review API routes. The code is not equivalent to a working production backend: the required tables/view/role are absent, the official account is absent, and published articles cannot be proven durable or readable across devices. Binary Storage, assignments, newsroom users, announcements, inbox, analytics, calendar editing, homepage layout, identity settings, and server-side scheduled publishing are not fully migrated. No claim of a complete live newsroom or production readiness is warranted.

## Release acceptance tests still required

After approved staging setup and then separately authorized production configuration, test with the official account only:

1. Sign in, sign out, session refresh, password recovery and callback on the approved HTTPS origin.
2. Create draft, read it back from PostgreSQL, edit it, and verify that a failed write is not shown as saved.
3. Publish and verify the public view/route only returns published, due, non-deleted records and excludes internal keys.
4. Open the same public URL from a clean second browser/device and verify the same persisted article.
5. Verify anonymous/other-user direct API and SQL access is denied for all private records and editor writes.
6. Run typecheck, production build, lint and browser-level checks against the staging Auth/database; then obtain explicit release authorization before deployment.
