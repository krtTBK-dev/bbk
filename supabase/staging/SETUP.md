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


## Gmail Apps Script setup and real-delivery evidence

No one needs to type, paste, or edit Apps Script code. The repository already contains the reviewed `Code.gs` and manifest, and the setup script pushes those files with `clasp`.

1. Sign in to Google as `krtbukitkepayang@gmail.com`. In Apps Script user settings (`https://script.google.com/home/usersettings`), enable **Google Apps Script API** for CLI deployment. Do not use a personal Gmail account or a different send-as identity.
2. On a trusted computer with this repository checked out on branch `arena/645367b9-bbk`, run `bash scripts/setup-krt-gmail-appsscript.sh`. When Google's sign-in opens, choose the official KRT account and approve Apps Script access. The script creates the standalone Web App project, pushes the repository-managed code and manifest, and creates a deployment configured to run as the deploying KRT account. It prints the editor link and `/exec` URL. This is an automated push; no code is manually entered.
3. Open the printed editor link. Choose `authorizeGmail` in the function selector, click **Run**, and approve the Gmail permission prompt. This only verifies the account and requests Gmail send permission; it sends no email. Confirm the active account is `krtbukitkepayang@gmail.com`.
4. In **Project Settings → Script Properties**, add `BBK_GMAIL_APPS_SCRIPT_SECRET`. Generate a new secret locally with `openssl rand -hex 32`; do not send or paste it into chat. The secret must be at least 32 bytes.
5. In GitHub → repository **Settings → Environments → `editorial-staging`**, set variable `BBK_STAGING_GMAIL_APPS_SCRIPT_URL` to the printed `/exec` URL, and secret `BBK_STAGING_GMAIL_APPS_SCRIPT_SECRET` to the exact same value stored in Apps Script. The staging workflow installs the matching `BBK_GMAIL_APPS_SCRIPT_SECRET` on the staging Worker; never add it to source files.
6. Tell the agent only **“konfigurasi Gmail staging selesai”**—do not share the URL or secret in chat. Once notified, the agent can run the staging-only `deploy-and-e2e` workflow. Its preflight sends an actual smoke email to `krtbukitkepayang@gmail.com` before any migration or Worker deployment. After the staging deployment, a synthetic complaint is posted through the public API, verified as persisted with notification status `sent`, then deleted from staging. The Actions log records the smoke-test ID/receipt and E2E pass/cleanup results; Apps Script → **Executions** shows the matching actual Gmail invocation.
7. If preflight stops before its Gmail `PASS` line, it does not deploy or apply the complaint migration. Do not rerun until its redacted failure is addressed. Production remains out of scope.

## Manual workflow operations

The existing `Editorial staging` workflow is the supported manual entry point on branch `arena/645367b9-bbk`:

- `media-acceptance` — storage-only live CRUD checks. It does not build, deploy, provision, or recover.
- `deploy-and-e2e` — first runs the complete read-only/configuration and temporary Storage preflight; only if that succeeds does it run local tests, build and deploy `bbk-editorial-staging`, verify the three pre-approved identities, and run guarded browser/API/Supabase acceptance plus cleanup/recovery.
- Schema/bootstrap and backup operations have separate job/ref gates. The target schema and the policy migration above are already applied; do not rerun schema changes as a shortcut for acceptance.

A green media-only run does not complete article workflow acceptance. The remaining full staging acceptance must prove login and RBAC for all three roles, journalist draft/submit and cross-owner restrictions, editor review/return/approve/publish, public visibility only for published articles, persistence and recovery/cleanup. No full `deploy-and-e2e` run has been performed in this continuation.
