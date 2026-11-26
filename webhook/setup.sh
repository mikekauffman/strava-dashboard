#!/usr/bin/env bash
# One-time setup for instant rebuilds:
#   deploys the Cloudflare Worker, stores its secrets, saves the GitHub token as
#   the repo's GH_PAT secret, and registers the Worker with Strava's webhook API.
# Run from the repo root:  bash webhook/setup.sh
# Needs: node/npx, gh (signed in), curl, openssl, a Cloudflare account.
set -euo pipefail
REPO=mikekauffman/strava-dashboard
STRAVA_CLIENT_ID=301029
cd "$(dirname "$0")"

echo "Paste your GitHub fine-grained token (Actions + Secrets: read and write on $REPO):"
read -rs GH_TOKEN; echo
echo "Paste your Strava client secret:"
read -rs STRAVA_SECRET; echo

echo "→ Checking Cloudflare sign-in…"
if ! npx --yes wrangler@latest whoami 2>/dev/null | grep -qi 'associated with the email\|account id'; then
  echo "→ Opening a browser to sign in to Cloudflare…"
  npx --yes wrangler@latest login
fi

echo "→ Deploying Worker…"
DEPLOY_OUT=$(npx --yes wrangler@latest deploy 2>&1 | tee /dev/stderr)
URL=$(echo "$DEPLOY_OUT" | grep -oE 'https://[a-zA-Z0-9.-]+\.workers\.dev' | head -1)
if [ -z "$URL" ]; then echo "Couldn't find the workers.dev URL in the output above."; exit 1; fi
echo "→ Worker URL: $URL"

VERIFY=$(openssl rand -hex 16)
printf '%s' "$VERIFY"   | npx --yes wrangler@latest secret put VERIFY_TOKEN
printf '%s' "$GH_TOKEN" | npx --yes wrangler@latest secret put GITHUB_TOKEN

echo "→ Saving GH_PAT repo secret (lets the nightly job store rotated Strava tokens)…"
gh secret set GH_PAT -R "$REPO" -b "$GH_TOKEN"

echo "→ Registering webhook with Strava…"
RESP=$(curl -s -X POST https://www.strava.com/api/v3/push_subscriptions \
  -F client_id="$STRAVA_CLIENT_ID" -F client_secret="$STRAVA_SECRET" \
  -F callback_url="$URL" -F verify_token="$VERIFY")
echo "Strava said: $RESP"
if echo "$RESP" | grep -q '"id"'; then
  echo "✓ Done. Upload or edit an activity and the site rebuilds within about a minute."
else
  echo "If it says a subscription already exists, list it with:"
  echo "  curl -s -G https://www.strava.com/api/v3/push_subscriptions -d client_id=$STRAVA_CLIENT_ID -d client_secret=<secret>"
fi
