# TailRemote Desktop

Native LAN viewer for [TailRemote](https://github.com/LewisOrton/tailremote).

The host already serves a browser viewer. A desktop client exists because a browser cannot be a remote-control surface:

1. **Fullscreen** — HTML fullscreen still has browser chrome; Escape exits it.
2. **Shortcuts** — Cmd/Ctrl+W, Cmd+Q, refresh, find, and many others never reach the host.
3. **IME** — switching between Chinese and English, Hangul, or Japanese composition is handled by the *local* OS, so the remote IME never sees the keys.

This app is a thin native shell: system WebView for the existing viewer (WebRTC + HEVC), plus OS-level input capture when you lock onto a session.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Language | Rust | Fast, small, real OS APIs |
| Shell | [Tauri 2](https://tauri.app) / wry | WKWebView, WebView2, WebKitGTK — no bundled Chrome |
| Video / UI | Host web viewer at `http://<lan>:7444/?token=` | Do not reimplement TailRTC |
| Input | Native hooks | Keys must be consumed *before* the WebView and IME |

Not Electron. Not CEF. Installer stays small because the browser engine is already on the OS.

LAN Direct Network is **plain HTTP** on port **7444** (token in the URL). Media still uses DTLS-SRTP. This client does not talk Tailscale yet.

## Status

- [x] Connect UI, URL normalize, session window
- [x] Native (OS) fullscreen on the session window
- [x] JS bridge so captured keys can be injected into the host viewer
- [x] macOS CGEvent tap + Latin input-source lock (Ctrl+Space / CapsLock)
- [x] Windows `WH_KEYBOARD_LL` + IME detach
- [x] Linux XGrabKey (X11) + GTK key filter (Wayland: window-visible keys only)
- [ ] Pointer lock / exclusive cursor

Local release chord (never forwarded): **Ctrl+Alt+Backspace**.

### Linux WebRTC

WebKitGTK’s WebRTC/HEVC path is weaker than Chromium. Hardware HEVC depends on GStreamer plugins. If a session fails to decode on Linux, that is a WebKitGTK limit, not a TailRemote host bug.

## Develop

Needs Rust, Node, and the [Tauri 2 platform deps](https://v2.tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev
```

`tauri dev` is for UI iteration only. Prefer a packaged `.app` when testing Accessibility / IME capture.

## Package locally

```bash
npm run tauri build
```

macOS output: `src-tauri/target/release/bundle/macos/TailRemote Desktop.app`

The macOS build is then re-signed so the designated requirement stays stable across versions. If a **Developer ID Application** identity or `APPLE_SIGNING_IDENTITY` is available, that certificate is used. Otherwise the app is ad-hoc signed with `identifier "com.tailremote.desktop"`. Either way, Accessibility grants survive later upgrades of the same signing identity.

Open the `.app`, connect to the host, then grant **TailRemote Desktop** under System Settings → Privacy & Security → Accessibility. Quit and reopen once after granting. The first install of a newly signed build needs that grant once more; later upgrades of the same identity do not.

GitHub Release builds use the same ad-hoc signature unless those Apple secrets are present. Empty `APPLE_*` values are ignored, because Tauri otherwise tries to import a blank PKCS#12 certificate and the macOS job fails.

To ship with Apple notarization, create a Developer ID Application certificate and add the usual Tauri secrets to GitHub Actions: `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, plus notarization credentials (`APPLE_ID` / `APPLE_PASSWORD` / `APPLE_TEAM_ID`, or the App Store Connect API key secrets).

On the host: `tailremote direct on`, then paste the Direct Network URL into the app.

## Release

One command from a clean `main`:

```bash
npm run release              # 0.1.0 → 0.1.1
npm run release -- minor
npm run release -- major
npm run release -- 0.2.0     # exact
npm run release -- current   # first publish of the version already in the files
```

That bumps `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`, commits, tags `vX.Y.Z`, and pushes. GitHub Actions then builds macOS (Apple Silicon + Intel), Linux (x86_64 + ARM64), and Windows (x64 + ARM64) in parallel, and attaches the installers to the GitHub Release.

CI runs typecheck, license checks, and `cargo test` on every pull request and push to `main`. Frontend checks run once; platform tests run in parallel on macOS, Linux x86_64/ARM64, and Windows x64/ARM64.

## Website

The product site lives in [`site/`](site/). It is a static page hosted on Cloudflare Workers static assets, which is free: asset requests are unlimited, and this site does not run Worker script logic.

No CI/CD. Publish from this machine with one command:

```bash
npm run site:deploy
```

The first run opens a browser if Wrangler is not signed in to Cloudflare. After that, the same command uploads `site/` and publishes https://tailremote-desktop.helix-ai.app.

Local preview:

```bash
npm run site:preview
```

Then open http://127.0.0.1:8787.

## License


TailRemote Desktop is licensed under the [MIT License](LICENSE). Third-party components and their licenses are listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). After changing npm or Cargo dependencies, run `npm run licenses` to refresh that document.

Independent viewer. It loads the host’s web UI over the network and does not vendor TailRemote source. TailRemote itself is AGPL-3.0.
