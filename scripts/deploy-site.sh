#!/usr/bin/env bash
# Publish the product website to Cloudflare Workers (static assets, free plan).
#
#   npm run site:deploy
#
# First run opens a browser for `wrangler login` if this machine is not signed in.
# Subsequent publishes are this one command.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

wrangler_version="4.176.0"

if [[ ! -f site/index.html ]]; then
  echo "site/index.html is missing." >&2
  exit 1
fi

if [[ ! -f wrangler.jsonc ]]; then
  echo "wrangler.jsonc is missing." >&2
  exit 1
fi

wrangler() {
  npx --yes "wrangler@${wrangler_version}" "$@"
}

whoami_out="$(wrangler whoami 2>&1 || true)"
if printf '%s\n' "$whoami_out" | grep -qiE 'not authenticated|please run .wrangler login'; then
  echo "Cloudflare login required. A browser window will open."
  wrangler login
  whoami_out="$(wrangler whoami 2>&1 || true)"
  if printf '%s\n' "$whoami_out" | grep -qiE 'not authenticated|please run .wrangler login'; then
    echo "Still not signed in to Cloudflare." >&2
    printf '%s\n' "$whoami_out" >&2
    exit 1
  fi
fi

echo "Deploying site/ to Cloudflare Workers…"
wrangler deploy

echo
echo "Published. The workers.dev URL is printed above."
echo "Custom domains can be attached later in the Cloudflare dashboard."
