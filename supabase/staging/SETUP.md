# BBK editorial staging bootstrap

This target is **only** Supabase project `xoilwpfffnhzemvftwxs` (`bbk-staging`, `ap-southeast-1`). Do not copy this bootstrap into a production deployment. It is derived from the reviewed candidate baseline but has a separate migration name and manifest ID; it does not activate Migration 0004 on production.

## 1. Bootstrap the empty staging database

The workflow checks the project ref and a pinned SHA-256 digest, and applies only `supabase/staging/0001_editorial_bootstrap.sql` to the fixed staging project. It has two explicit manual operations: `bootstrap-schema` and `deploy-and-e2e`. The workflow is available on `arena/645367b9-bbk` and was successfully dispatched without merging to `main`.

Required environment values/secrets are listed in the workflow and must be stored in the GitHub environment, never in this file, a commit, or chat:

- Secrets: `BBK_STAGING_SUPABASE_ACCESS_TOKEN` (database-write scope limited to this staging project) and `BBK_STAGING_DB_PASSWORD`.

The first migration attempt through the Supabase management connector returned a SQL syntax error and was rolled back. Follow-up inspection confirmed the staging project still has zero public tables, no `newsroom-media` bucket, no Storage policies, and no migration history. Use the checked-in workflow, which submits the exact reviewed file rather than a reconstructed SQL fragment.

## 2. Install Storage policies through Supabase Dashboard

The SQL bootstrap intentionally leaves Storage RLS deny-by-default. The candidate explicitly requires the project Storage Policies dashboard because `storage.objects` is platform-owned; do not create or alter these policies as `postgres` from a SQL migration. In `bbk-staging` → Storage → Policies, add exactly:

1. `newsroom_media_public_read` — SELECT for `anon`, `authenticated`; USING `bucket_id = 'newsroom-media'`.
2. `newsroom_media_chief_editor_insert` — INSERT for `authenticated`; WITH CHECK `bucket_id = 'newsroom-media' AND public.is_bbk_chief_editor()`.
3. `newsroom_media_chief_editor_update` — UPDATE for `authenticated`; USING and WITH CHECK both `bucket_id = 'newsroom-media' AND public.is_bbk_chief_editor()`.
4. `newsroom_media_chief_editor_delete` — DELETE for `authenticated`; USING `bucket_id = 'newsroom-media' AND public.is_bbk_chief_editor()`.

Verify that these are the only policies on `storage.objects`. The bucket is public for image reads; uploads, replacements and deletes require the Chief Editor predicate.

## 3. Provision dedicated staging editorial test identities

Do **not** copy the production Chief Editor identity or password into staging. The E2E runner explicitly rejects the production address `krtbukitkepayang@gmail.com`.

The `deploy-and-e2e` operation now runs `scripts/provision-editorial-staging-acceptance.mjs` after the staging Worker and its secrets are installed. It uses only the dedicated GitHub Environment test credentials:

- `BBK_STAGING_CHIEF_TEST_EMAIL` / `BBK_STAGING_CHIEF_TEST_PASSWORD`
- `BBK_STAGING_ASSISTANT_TEST_EMAIL` / `BBK_STAGING_ASSISTANT_TEST_PASSWORD`
- `BBK_STAGING_JOURNALIST_TEST_EMAIL` / `BBK_STAGING_JOURNALIST_TEST_PASSWORD`

The staging RBAC migration is followed by `0005_fix_initial_chief_service_role_bootstrap.sql`. It removes a redundant `request.jwt.claim.role` check from the private initial-Chief invitation function; the public and private RPC EXECUTE grants remain restricted to `service_role`, which is the authorization boundary. This avoids depending on a legacy individual JWT claim setting while preserving the non-production bootstrap boundary. The local migration test verifies that a caller with the `service_role` function grant succeeds even when that legacy claim setting is absent, while `anon` remains denied.

The provisioner is pinned to project `xoilwpfffnhzemvftwxs`, rejects the production Chief address, and requires the existing explicit non-production mutation approval. It uses the protected initial-Chief bootstrap endpoint, the editorial invitation/outbox flow, confirmed Auth identities, the signed-in onboarding RPC, and the Chief's journalist-approval RPC. It then verifies all three identities and active database roles before browser and Supabase acceptance proceed. It does not create or modify production users.

Do not insert rows directly into `editorial_roles`, do not copy production Auth records, and do not put credentials in chat, source files, or commits. If provisioning stops part-way, inspect the staging Auth users, invitation/outbox state, and role audit before retrying; do not delete identities or invitations blindly.

## 4. Staging Worker and browser acceptance

The workflow builds/deploys the distinct Worker `bbk-editorial-staging` (`wrangler.jsonc` `env.staging`) and then invokes the guarded Playwright runner. It sends the recovery service-role key only to the runner step. The runner strips that variable from the Playwright child environment; it is never set on the Worker.

Configure GitHub environment `editorial-staging`:

**Variables**

- `BBK_STAGING_SUPABASE_URL` — exactly `https://xoilwpfffnhzemvftwxs.supabase.co`.
- `BBK_STAGING_APP_URL` — the HTTPS URL of the dedicated `bbk-editorial-staging` Worker.
- `BBK_STAGING_APP_HOST` — its exact hostname, matching the URL.
- `BBK_PRODUCTION_APP_HOSTS` — comma-separated list containing every production hostname, including custom domains.

**Secrets**

- `BBK_STAGING_CLOUDFLARE_API_TOKEN` and `BBK_STAGING_CLOUDFLARE_ACCOUNT_ID` — deployment access scoped to the staging Worker/account.
- `BBK_STAGING_SUPABASE_ANON_KEY` — staging project's publishable/anon key.
- `BBK_STAGING_RECOVERY_SERVICE_ROLE_KEY` — staging service-role key; used by the runner's recovery code only. Never add it to Wrangler, app vars, build args or browser context.
- `BBK_STAGING_CHIEF_TEST_EMAIL` / `BBK_STAGING_CHIEF_TEST_PASSWORD` — akaun Ketua Editor ujian yang khusus untuk staging.
- `BBK_STAGING_ASSISTANT_TEST_EMAIL` / `BBK_STAGING_ASSISTANT_TEST_PASSWORD` — akaun Penolong Ketua Editor ujian yang khusus untuk staging.
- `BBK_STAGING_JOURNALIST_TEST_EMAIL` / `BBK_STAGING_JOURNALIST_TEST_PASSWORD` — akaun Wartawan ujian yang khusus untuk staging.
- `BBK_STAGING_MUTATION_APPROVAL` — exact value `I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET`.

All three test identities must be confirmed, distinct, and separate from `krtbukitkepayang@gmail.com`. The production Chief Editor identity must never be used by the staging E2E runner. Keep these credentials only in the protected GitHub Environment; do not place them in source files or chat.

Run `deploy-and-e2e` only after steps 1–3 are complete and the deployment URL/host variables are correct. A successful workflow run is the required evidence for the actual browser → API → Supabase flow and recovery. `--list`, build, or a green schema-bootstrap job alone is not E2E acceptance.
