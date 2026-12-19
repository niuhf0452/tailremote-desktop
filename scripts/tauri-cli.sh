#!/usr/bin/env bash
# Wrap the Tauri CLI so macOS release bundles get a stable signature.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

npx tauri "$@"

if [[ "${1:-}" == "build" && "$(uname -s)" == "Darwin" ]]; then
  bash "$root/scripts/macos-sign.sh" "$@"
fi
