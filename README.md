# bbk

## Staging and production boundaries

### Staging deployment

The integration branch `integration/bbk-editorial-staging-20261210` is deployed to the dedicated Worker `bbk-editorial-staging` by the GitHub Actions workflow `.github/workflows/editorial-staging.yml`.

That workflow is the authoritative staging deployment and live acceptance path. It pins the staging Supabase project, runs the browser-to-API-to-Supabase test, verifies Auth/RBAC/RLS/Storage, and restores/removes test data.

The separate Cloudflare Workers Builds trigger for this integration branch is **validation only**:

- Build command: `npm run build:cloudflare`
- Deploy command: `npx wrangler deploy --dry-run --env staging`
- Branch filter: `integration/bbk-editorial-staging-20261210` only

The dry-run validates the OpenNext/Cloudflare bundle and the named staging configuration. It does not publish a Worker. Do not replace it with a production deploy command or an unqualified top-level preview command. Preview service bindings can call the bound Worker's production deployment.

### Production release

Production release is separate and remains gated by the production activation runbook, production-origin backup/decrypt/restore evidence, Storage-bytes recovery, Dashboard policy verification, branch reconciliation, independent review and explicit change approval.

A successful staging pipeline or local SQL rehearsal is not production approval. Do not apply production SQL or deploy the production Worker from this staging branch.
