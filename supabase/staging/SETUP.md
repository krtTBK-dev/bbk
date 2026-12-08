# BBK editorial staging operations

## Target and current state

All live operations in this runbook are pinned to Supabase project `xoilwpfffnhzemvftwxs` (`bbk-staging`, `ap-southeast-1`) and Worker `bbk-editorial-staging`. Production is outside this work and must not be deployed, migrated, or used for test data.

Read-only project checks confirm the staging migrations through `20261208051151_bbk_newsroom_media_editor_policies` are recorded, and the three distinct staging identities have exactly one active role each: `chief_editor`, `assistant_chief_editor`, and `journalist`. The complaint/Gmail migration `20261208060000_bbk_complaints_gmail_notifications.sql` is prepared in this branch but is not yet applied; the approved staging deployment workflow applies it only after local tests pass. Do not create or overwrite accounts unless a separate, reviewed staging task requires it.

## Storage policies — applied through versioned migration

Migration `20261208051151_bbk_newsroom_media_editor_policies.sql` is recorded for project `xoilwpfffnhzemvftwxs`. Read-only `storage.objects` inspection confirmed exactly these four policies:

- `bbk_newsroom_media_editor_select` — SELECT, authenticated; bucket `newsroom-media` and `public.is_bbk_editor()`.
- `bbk_newsroom_media_editor_insert` — INSERT, authenticated; same bucket/editor predicate plus `owner_id = auth.uid()`.
- `bbk_newsroom_media_editor_update` — UPDATE, authenticated; bucket/editor predicate in USING and WITH CHECK.
- `bbk_newsroom_media_editor_delete` — DELETE, authenticated; bucket/editor predicate.

No journalist or anonymous mutation policy is present. The bucket is public for direct object reads; this does not permit anonymous object listing or mutation. Metadata is set to 10 MiB maximum and MIME allowlist JPEG, PNG, WebP and GIF.

The Dashboard-only comments in historical bootstrap `0001_editorial_bootstrap.sql` describe the earlier deny-by-default state; they are now clarified to point to the versioned follow-up migration. `storage_policies_editorial.sql` is a companion review copy, not an additional install step. Future changes must use a new reviewed, staging-only migration and preserve the four-policy boundary. Before any deployment, recheck policy names, commands, roles, predicates, bucket metadata and absence of unexpected policies; stop on drift.

**Live media result:** manual operation `media-acceptance` in workflow run [47999204302](https://github.com/krtTBK-dev/bbk/actions/runs/47999204302) passed against the pinned staging Supabase project. It authenticated the three real test roles, verified both editors can upload/read/update/delete, verified direct public reads and journalist denials, and confirmed test-object cleanup. A follow-up read-only query found no `editorial/media-acceptance-*` objects remaining. This run did not build or deploy the Worker.

## GitHub Environment `editorial-staging`

Store configuration only in the repository environment—never in source files or chat. The workflows fail closed before deployment if preflight requirements are absent or inconsistent.

**Variables**

- `BBK_STAGING_APP_URL` — HTTPS origin of the dedicated staging Worker.
- `BBK_STAGING_APP_HOST` — exact hostname of that URL; it must match the existing Auth Site URL and callbacks.
- `BBK_PRODUCTION_APP_HOSTS` — comma-separated production hostname denylist.
- `BBK_PRODUCTION_EMAIL_DOMAINS` — keep exactly `gmail.com` in the production sender-domain denylist.
- `BBK_STAGING_GMAIL_APPS_SCRIPT_URL` — deployed Apps Script web-app URL ending in `/exec`; the script must run as `krtbukitkepayang@gmail.com`.

**Secrets**

- `BBK_STAGING_SUPABASE_ACCESS_TOKEN` and `BBK_STAGING_DB_PASSWORD` — staging-only management/migration access.
- `BBK_STAGING_SUPABASE_ANON_KEY` and `BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY` — keys for the pinned staging project. The service-role key is used only by guarded server-side steps and recovery; it is never set on a browser.
- `BBK_STAGING_MUTATION_APPROVAL` — exact value `I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET`.
- `BBK_STAGING_CLOUDFLARE_API_TOKEN` and `BBK_STAGING_CLOUDFLARE_ACCOUNT_ID` — scoped to the dedicated staging Worker/account.
- `BBK_STAGING_EDITORIAL_OUTBOX_SECRET`, `BBK_STAGING_INITIAL_CHIEF_BOOTSTRAP_SECRET`, and `BBK_STAGING_EDITORIAL_OPERATOR_SECRET` — distinct staging Worker secrets.
- `BBK_STAGING_GMAIL_APPS_SCRIPT_SECRET` — at least 32 bytes; set the identical value in Apps Script Project Settings → Script Properties as `BBK_GMAIL_APPS_SCRIPT_SECRET`. Never commit or print it.
- `BBK_STAGING_CHIEF_TEST_EMAIL` / `PASSWORD`, `BBK_STAGING_ASSISTANT_TEST_EMAIL` / `PASSWORD`, and `BBK_STAGING_JOURNALIST_TEST_EMAIL` / `PASSWORD` — three distinct confirmed non-production identities with their matching active roles.

Use the same `BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY` for provisioning and recovery. Do not create separate service-role values for the two purposes.


## Apps Script authentication status and safe next step

The Apps Script API toggle being **On** is necessary but does not authorize this workspace to create or deploy a project. The previously attempted `clasp login` used an OAuth redirect to `localhost`; that process was stopped and the repository setup script that invoked it has been removed.

The supported `clasp` alternatives were checked against the installed `@google/clasp` 3.4.1 documentation:

- `clasp login --no-localhost` avoids the localhost callback, but requires copying the OAuth authorization code into the CLI. That still requires terminal interaction and exposes a credential to the CLI, so it does not satisfy the stated user constraints.
- `clasp --adc` is documented by `clasp` as **experimental/not working** for service accounts; service accounts cannot own Apps Script projects and need explicit project sharing. It is not an acceptable production setup path here.
- A custom OAuth client or service-account-based deployment would require additional Google Cloud credentials and configuration, and is not a browser-only approval flow in the current Arena tools.
- The connected Gmail/Drive tools do not expose Apps Script project creation, source upload, or deployment. No Apps Script connector is available in this session.

Therefore there is currently **no verified method in this Arena session** that both deploys the checked-in script and meets all constraints (browser-only user approval, no terminal, no manual code edits, no credential disclosure). Do not run the staging workflow until a supported Apps Script authorization/deployment path exists. No Apps Script project, Script Property, GitHub Apps Script secret, or `/exec` URL has been configured through this workspace.

Once a supported deployment route is available, the required app configuration remains: deploy as `krtbukitkepayang@gmail.com`; authorize the Gmail scope; store `BBK_GMAIL_APPS_SCRIPT_SECRET` in Script Properties; set GitHub Environment variable `BBK_STAGING_GMAIL_APPS_SCRIPT_URL` and matching secret `BBK_STAGING_GMAIL_APPS_SCRIPT_SECRET`. Never send secret values in chat. Only then run the staging-only preflight, confirm the real Gmail smoke message, apply the complaint migration, deploy the staging Worker, and run complaint E2E—in that order.

## Manual workflow operations

The existing `Editorial staging` workflow is the supported manual entry point on branch `arena/645367b9-bbk`:

- `media-acceptance` — storage-only live CRUD checks. It does not build, deploy, provision, or recover.
- `deploy-and-e2e` — first runs the complete read-only/configuration and temporary Storage preflight; only if that succeeds does it run local tests, build and deploy `bbk-editorial-staging`, verify the three pre-approved identities, and run guarded browser/API/Supabase acceptance plus cleanup/recovery.
- Schema/bootstrap and backup operations have separate job/ref gates. The target schema and the policy migration above are already applied; do not rerun schema changes as a shortcut for acceptance.

A green media-only run does not complete article workflow acceptance. The remaining full staging acceptance must prove login and RBAC for all three roles, journalist draft/submit and cross-owner restrictions, editor review/return/approve/publish, public visibility only for published articles, persistence and recovery/cleanup. No full `deploy-and-e2e` run has been performed in this continuation.
