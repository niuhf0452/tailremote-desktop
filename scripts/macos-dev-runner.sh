#!/usr/bin/env bash
# Run the unpackaged debug binary from inside a fake .app so:
# 1. WKWebView honors NSAppTransportSecurity (LAN http://)
# 2. Accessibility TCC attaches to this bundle, not Cursor/cargo
#
# Must copy + sign (not `ln`). A hardlink keeps the cargo binary's
# identity, so macOS keeps prompting even after the user granted access.
# The designated requirement is pinned to the bundle id so rebuilds keep
# the Accessibility grant.
set -euo pipefail

bin="${1:?missing binary}"
shift

root="$(cd "$(dirname "$bin")" && pwd)"
base="$(basename "$bin")"
app="$root/${base}.app"
macos_dir="$app/Contents/MacOS"
mkdir -p "$macos_dir"

cat > "$app/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>tailremote-desktop</string>
  <key>CFBundleIdentifier</key>
  <string>com.tailremote.desktop</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>TailRemote Desktop</string>
  <key>CFBundleDisplayName</key>
  <string>TailRemote Desktop</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleVersion</key>
  <string>0.1.0</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
    <key>NSAllowsArbitraryLoadsInWebContent</key>
    <true/>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
  <key>NSCameraUsageDescription</key>
  <string>TailRemote may request camera access for the remote session.</string>
  <key>NSMicrophoneUsageDescription</key>
  <string>TailRemote may request microphone access for the remote session.</string>
  <key>NSAccessibilityUsageDescription</key>
  <string>TailRemote Desktop intercepts IME shortcuts (Ctrl+Space, CapsLock) so they reach the remote host instead of this Mac.</string>
</dict>
</plist>
EOF

# Copy (not hardlink) so the running path is inside the bundle.
cp -f "$bin" "$macos_dir/tailremote-desktop"
chmod +x "$macos_dir/tailremote-desktop"

# Ad-hoc sign with a stable designated requirement so TCC survives rebuilds.
req='=designated => identifier "com.tailremote.desktop"'
codesign --force --sign - --identifier com.tailremote.desktop -r "$req" "$macos_dir/tailremote-desktop" >/dev/null 2>&1 || true
codesign --force --sign - --identifier com.tailremote.desktop -r "$req" "$app" >/dev/null 2>&1 || true

exec "$macos_dir/tailremote-desktop" "$@"
