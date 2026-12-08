#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT_DIR="$ROOT/google-apps-script"
PROJECT_TITLE='BBK KRT Gmail Notifications'

if ! command -v node >/dev/null 2>&1 || ! command -v npx >/dev/null 2>&1; then
  echo 'Node.js and npm are required to deploy the checked-in Apps Script files.' >&2
  exit 2
fi

# clasp login opens Google's OAuth consent in a browser. The operator must select
# the official KRT account; no OAuth token or Gmail password is read by this script.
npx --yes @google/clasp login

if [[ ! -f "$SCRIPT_DIR/.clasp.json" ]]; then
  echo 'Creating a standalone Gmail Apps Script project in the authenticated Google account...'
  (cd "$SCRIPT_DIR" && npx --yes @google/clasp create --type webapp --title "$PROJECT_TITLE")
fi

echo 'Pushing the repository-managed Code.gs and manifest to Apps Script...'
(cd "$SCRIPT_DIR" && npx --yes @google/clasp push --force)

echo 'Creating a web-app deployment as the authenticated account...'
(cd "$SCRIPT_DIR" && npx --yes @google/clasp deploy --description "$PROJECT_TITLE")

SCRIPT_ID="$(node -e "process.stdout.write(JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')).scriptId)" "$SCRIPT_DIR/.clasp.json")"
echo
echo "Apps Script editor: https://script.google.com/home/projects/${SCRIPT_ID}/edit"
echo 'Deployment created. Copy the /exec URL from the clasp output into GitHub Environment variable BBK_STAGING_GMAIL_APPS_SCRIPT_URL.'
echo 'In the editor, run authorizeGmail once and approve Gmail access; then configure BBK_GMAIL_APPS_SCRIPT_SECRET in Project Settings and add the same value as GitHub Environment secret BBK_STAGING_GMAIL_APPS_SCRIPT_SECRET.'
echo 'Do not send the secret to anyone or commit it.'
