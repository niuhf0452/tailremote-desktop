#!/usr/bin/env bash
# Give the macOS bundle a stable designated requirement so TCC grants
# (Accessibility, etc.) survive upgrades.
#
# Ad-hoc signing without an explicit requirement pins TCC to the binary
# cdhash, which changes on every rebuild. Certificate identities already
# produce a stable requirement; this script keeps those and only rewrites
# ad-hoc signatures.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
bundle_id="com.tailremote.desktop"
product_name="TailRemote Desktop"
entitlements="$root/src-tauri/Entitlements.plist"

target=""
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  case "${args[$i]}" in
    --target)
      target="${args[$((i + 1))]:-}"
      ;;
    --target=*)
      target="${args[$i]#--target=}"
      ;;
  esac
done

profile="release"
target_root="$root/src-tauri/target"
if [[ -n "$target" ]]; then
  bundle_root="$target_root/$target/$profile/bundle"
else
  bundle_root="$target_root/$profile/bundle"
fi

app="$bundle_root/macos/${product_name}.app"
if [[ "${1:-}" == *.app && -d "${1}" ]]; then
  app="$1"
fi

if [[ "$(uname -s)" != "Darwin" ]]; then
  exit 0
fi

if [[ ! -d "$app" ]]; then
  echo "macOS app bundle not found: $app" >&2
  exit 1
fi

resolve_identity() {
  if [[ -n "${APPLE_SIGNING_IDENTITY:-}" && "${APPLE_SIGNING_IDENTITY}" != "-" ]]; then
    printf '%s\n' "$APPLE_SIGNING_IDENTITY"
    return
  fi

  local developer_id
  developer_id="$(
    security find-identity -v -p codesigning 2>/dev/null \
      | awk -F'"' '/Developer ID Application/ { print $2; exit }'
  )"
  if [[ -n "$developer_id" ]]; then
    printf '%s\n' "$developer_id"
    return
  fi

  printf '%s\n' "-"
}

designated_requirement() {
  codesign -d -r- "$1" 2>&1 | awk '/designated/{print; exit}'
}

already_stable() {
  local path="$1"
  local dr
  dr="$(designated_requirement "$path")"
  [[ -n "$dr" && "$dr" != *cdhash* ]]
}

sign_app() {
  local path="$1"
  local identity="$2"
  local -a cmd=(
    codesign --force --options runtime
    --entitlements "$entitlements"
    --identifier "$bundle_id"
    --sign "$identity"
  )

  if [[ "$identity" == "-" ]]; then
    cmd+=(-r "=designated => identifier \"$bundle_id\"")
  else
    cmd+=(--timestamp)
  fi

  local macos_dir="$path/Contents/MacOS"
  local bin
  shopt -s nullglob
  for bin in "$macos_dir"/*; do
    [[ -f "$bin" ]] || continue
    "${cmd[@]}" "$bin"
  done
  shopt -u nullglob
  "${cmd[@]}" "$path"
}

rebuild_dmg_if_needed() {
  local signed_app="$1"
  local dmg_dir="$bundle_root/dmg"
  [[ "$signed_app" == "$bundle_root/macos/${product_name}.app" ]] || return 0
  [[ -d "$dmg_dir" ]] || return 0

  local dmg
  shopt -s nullglob
  for dmg in "$dmg_dir"/*.dmg; do
    local stage
    stage="$(mktemp -d)"
    cp -R "$signed_app" "$stage/"
    ln -s /Applications "$stage/Applications"
    hdiutil create -volname "$product_name" -srcfolder "$stage" -ov -format UDZO "$dmg" >/dev/null
    rm -rf "$stage"
    echo "Rebuilt $(basename "$dmg") with the signed app."
  done
  shopt -u nullglob
}

refresh_tarball_if_needed() {
  local signed_app="$1"
  local tarball="${signed_app}.tar.gz"
  [[ -f "$tarball" ]] || return 0
  tar czf "$tarball" -C "$(dirname "$signed_app")" "$(basename "$signed_app")"
}

identity="$(resolve_identity)"

if already_stable "$app"; then
  echo "macOS signature already has a stable designated requirement:"
  designated_requirement "$app"
  exit 0
fi

echo "Signing $app"
echo "Identity: $identity"
sign_app "$app" "$identity"

dr="$(designated_requirement "$app")"
if [[ "$dr" == *cdhash* ]]; then
  echo "Signing failed to produce a stable designated requirement: $dr" >&2
  exit 1
fi

echo "$dr"
codesign --verify --deep --strict "$app"

rebuild_dmg_if_needed "$app"
refresh_tarball_if_needed "$app"
