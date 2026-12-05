# Supabase editorial backend

The editorial backend uses Supabase Auth SSR cookies, PostgreSQL, and RLS. It never places a service-role secret in browser code. The official account is restricted in both server checks and `public.is_bbk_chief_editor()` to the exact normalized email `krtbukitkepayang@gmail.com` plus an explicit `super_admin` or `chief_editor` row.

## Important audit result

The live project `mplzoqudbzrevhehghbc` was inspected read-only before writing the migration. Its `public` schema had **no tables, views, or migration history**; `auth.users` was empty; `storage.buckets` was empty. Therefore `0001_initial_schema.sql` and the candidate `0002_security_remediation_candidate.sql` do not describe the current live database and the candidate's preconditions fail. Do not execute that candidate.

The candidate was reviewed in full. It is a broad remediation for a pre-existing 0001 schema, and performs global/default ACL revocations, RLS/policy assumptions, public projections, and grants. The live project currently has global default ACLs for both `postgres` and `supabase_admin` that grant `anon` and `authenticated` all privileges on newly created public relations/functions; the `public` schema itself has USAGE but not CREATE for those API roles. This makes explicit per-object privilege revocation in the new migration essential. Its first-admin routine requires exactly one confirmed Auth user and assigns legacy `admin` (not either requested role). This is not an appropriate bootstrap for the empty live project. Its `rls_auto_enable()` event trigger is SECURITY DEFINER, owned by postgres, pinned to `pg_catalog`, and only enables RLS for newly created `public` tables. It catches/logs enable failures; it does not create policies or grants. Its execute ACL includes PUBLIC/anon/authenticated, but PostgreSQL event-trigger routines cannot be invoked as normal client RPCs. The new migration does not alter that pre-existing trigger.

## Setup (manual, not performed by this change)

1. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SITE_URL` in the deployment environment. Do not add a service-role key to the app.
2. Do **not** run `supabase db push` yet. `migrations/0001_initial_schema.sql` is still in the CLI migration directory, has never been applied to the live project, and creates the legacy schema/policies. A CLI push would apply it as well. `candidates/0003_editorial_backend_candidate.sql` is a review artifact only, outside the migration runner; it is additive and does not import, overwrite, or delete existing seed content. First approve a complete migration chain that resolves the legacy baseline and this candidate together.
3. Public signups are currently disabled in the live Auth configuration (verified after the change). Before launch, set the production Site URL and exact approved redirect URL(s) for `/auth/callback`; confirm password-recovery email delivery and sender settings.
4. Create/invite and confirm the official Auth user out of band. Verify its UUID and normalized email in the dashboard. No user exists in the inspected project as of the audit.
5. As the trusted database owner, run the one-time `editorial_roles` insert shown at the end of the migration for that verified UUID. Never expose role assignment through an app route or client grant.
6. Create the private `newsroom-media` Storage bucket and separately reviewed Storage RLS policies before enabling binary uploads. No bucket was present during the read-only audit; media route/upload remains a manual configuration requirement.

## Current scope and limitations

The repository now contains app code and a **candidate-only** schema for editorial article drafts/publication, an append-only review log, and editorial media metadata. The public article endpoint reads a restricted view; admin writes are behind verified Auth plus PostgreSQL RLS. Configured newsroom state skips localStorage persistence; article/media/review routes write to Supabase and the app polls for remote changes. Existing public demo seed content remains in the app and was not deleted.

This is **not complete acceptance**. Categories are still static; assignments, reporter accounts, announcements, homepage/calendar/settings/inbox/analytics and several other former newsroom modules are not migrated to PostgreSQL. Binary image uploads are deliberately disabled until a private Storage bucket and policies are reviewed/applied. Scheduled articles are recorded but no server scheduler publishes them automatically. Reviews/media/article changes have not been tested against a migrated database or real account. Two-browser sync, logout/login durability, and public article visibility remain unverified in the live project.

This repo change does not deploy, run SQL against the project, create an Auth user, configure a production redirect, upload binary media to Storage, or claim two-device acceptance. It did disable public Auth signup on the live Supabase project.
