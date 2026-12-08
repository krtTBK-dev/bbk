# BBK editorial staging bootstrap

This target is **only** Supabase project `xoilwpfffnhzemvftwxs` (`bbk-staging`, `ap-southeast-1`). Do not copy this bootstrap into a production deployment. It is derived from the reviewed candidate baseline but has a separate migration name and manifest ID; it does not activate Migration 0004 on production.

## 1. Bootstrap the empty staging database

The workflow checks the project ref and a pinned SHA-256 digest, and applies only `supabase/staging/0001_editorial_bootstrap.sql` to the fixed staging project. It has two explicit manual operations: `bootstrap-schema` and `deploy-and-e2e`. The workflow is available on `arena/645367b9-bbk` and was successfully dispatched without merging to `main`.

Required environment values/secrets are listed in the workflow and must be stored in the GitHub environment, never in this file, a commit, or chat:

- Secrets: `BBK_STAGING_SUPABASE_ACCESS_TOKEN` (database-write scope limited to this staging project) and `BBK_STAGING_DB_PASSWORD`.

The initial migration attempt through the Supabase management connector returned a SQL syntax error and was rolled back. That historical result is not the current staging state: the staging bootstrap was subsequently applied through the checked-in workflow. Before any further staging action, verify the target project and its current migration/bucket state read-only; never use this historical note as evidence of current state.

## 2. Storage policies — installed and verified on staging

The four policies for project `xoilwpfffnhzemvftwxs` have now been installed through Supabase Dashboard → Storage → Policies and verified in `storage.objects` (SELECT, INSERT, UPDATE, DELETE). The verified policy names are `bbk_newsroom_media_editor_select`, `bbk_newsroom_media_editor_insert`, `bbk_newsroom_media_editor_update`, and `bbk_newsroom_media_editor_delete`. Each is scoped to bucket `newsroom-media` and the authenticated editor predicate `public.is_bbk_editor()`; INSERT additionally checks that the object owner is the authenticated user. These rules do not grant journalists Storage-management access. The bucket remains public for direct object reads; public read does not grant object listing or mutation.

`storage_policies_editorial.sql` is the canonical definition/reference for those four policies. It is **not** a migration or a command to reapply: do not execute it through SQL, add a second set of policies, or alter platform-owned Storage ACLs. Before repeating media acceptance, recheck the exact policy names, commands, roles, predicates, bucket metadata, and absence of unexpected policies with read-only queries. If they drift, stop and have the staging owner review the Dashboard policy state.

Database policy presence is not operational acceptance. The remaining media acceptance is to use the real, confirmed staging Chief Editor and Assistant Chief Editor sessions to upload, read, replace, and delete a unique test object through the application/API, then verify cleanup. Also verify that a journalist cannot manage media. Do not use production identities or targets.

## 3. Create the staging editor identity

Create/confirm the official Chief Editor Auth identity in **staging only**, with email confirmation enabled. Never copy production Auth users/passwords or production data. Then grant the editorial role in the staging SQL editor only, using the confirmed identity and checking that exactly one row is inserted:

```sql
INSERT INTO public.editorial_roles (user_id, role)
SELECT id, 'chief_editor'
FROM auth.users
WHERE lower(btrim(email)) = 'krtbukitkepayang@gmail.com'
  AND email_confirmed_at IS NOT NULL;
```

Verify in the authenticated staging session that `public.is_bbk_chief_editor()` returns true. In the staging project's Auth URL configuration, set Site URL to the exact `BBK_STAGING_APP_URL` and allow only the staging origin/callback required by the app; do not add production URLs to the staging allowlist. Store the staging account password in the GitHub Actions `editorial-staging` environment secret `BBK_STAGING_EDITOR_PASSWORD`; do not put it in chat or the application deployment.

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
- `BBK_STAGING_EDITOR_EMAIL` — `krtbukitkepayang@gmail.com`.
- `BBK_STAGING_EDITOR_PASSWORD` — the confirmed staging-only editor password.
- `BBK_STAGING_MUTATION_APPROVAL` — exact value `I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET`.

Run `deploy-and-e2e` only after steps 1–3 are complete and the deployment URL/host variables are correct. A successful workflow run is the required evidence for the actual browser → API → Supabase flow and recovery. `--list`, build, or a green schema-bootstrap job alone is not E2E acceptance.
