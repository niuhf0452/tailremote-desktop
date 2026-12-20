#!/usr/bin/env bash
# Same checks as .github/workflows/ci.yml, on the current machine.
set -euo pipefail
cd "$(dirname "$0")/.."

# Local macOS .cargo/config.toml wraps binaries in a fake .app; tests should not.
export CARGO_TARGET_AARCH64_APPLE_DARWIN_RUNNER=/usr/bin/env
export CARGO_TARGET_X86_64_APPLE_DARWIN_RUNNER=/usr/bin/env

npx tsc --noEmit
node scripts/generate-licenses.mjs --check
cargo test --manifest-path src-tauri/Cargo.toml --locked
