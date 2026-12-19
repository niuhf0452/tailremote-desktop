#!/usr/bin/env bash
# Local preview of the product website with the same Wrangler asset router used in production.
#
#   npm run site:preview
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

wrangler_version="4.176.0"
npx --yes "wrangler@${wrangler_version}" dev --local --ip 127.0.0.1 --port 8787
