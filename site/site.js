const PREF_KEY = "tailremote.site.lang";
const REPO = "niuhf0452/tailremote-desktop";
const RELEASES = `https://github.com/${REPO}/releases`;

const zh = {
  skip: "跳到正文",
  navWhy: "为什么需要",
  navStart: "开始使用",
  navDownload: "下载",
  lang: "语言",
  langSystem: "跟随系统",
  langZh: "中文",
  langEn: "English",
  eyebrow: "局域网控制端",
  heroTitle: "TailRemote\n缺的那一块",
  heroLede:
    "TailRemote 在浏览器里已经能看画面。要真正上手，交给 Desktop：系统全屏，快捷键直达，输入法跟手。",
  download: "下载",
  source: "源代码",
  heroNote: "免费 · MIT · macOS / Windows / Linux",
  mockLede: "全屏、快捷键、输入法，一并带过去。",
  mockConnect: "连接",
  whyEyebrow: "浏览器做不到",
  whyTitle: "远程操作，不该困在浏览器里",
  whyFsTitle: "系统全屏",
  whyFsBody:
    "网页全屏仍露出浏览器边框，按 Esc 就会退出。Desktop 走系统全屏，画面铺满整块屏幕。",
  whyKeyTitle: "快捷键直达被控端",
  whyKeyBody:
    "Cmd/Ctrl+W、刷新、查找，常常被本机浏览器截走。锁定会话后，这些键会送到被控电脑。",
  whyImeTitle: "输入法跟手",
  whyImeBody:
    "中英切换、韩文和日文组字，都由本机处理，被控端收不到。打开捕获后，这些快捷键会送到被控电脑。",
  startEyebrow: "三步连上",
  startTitle: "被控端打开 Direct Network，这边贴上链接",
  step1Title: "被控端打开局域网",
  step1Body: "运行 tailremote direct on，复制 Direct Network 链接。默认端口 7444。",
  step2Title: "在 Desktop 中连接",
  step2Body: "贴上链接。应用会打开会话窗口，载入被控端现成的网页画面。",
  step3Title: "锁定输入，开始操作",
  step3Body:
    "macOS 请到系统设置 → 隐私与安全性 → 辅助功能，允许 TailRemote Desktop，然后完全退出再打开。本地退出捕获：Ctrl+Alt+Backspace。",
  stackEyebrow: "实现方式",
  stackTitle: "只做外壳，画面仍由被控端提供",
  stackNativeTitle: "系统 WebView",
  stackNativeBody:
    "Tauri 2 调用系统自带的 WKWebView、WebView2、WebKitGTK，不捆绑 Chrome，安装包很小。视频仍走被控端的 WebRTC + HEVC。",
  stackLanTitle: "局域网直连",
  stackLanBody:
    "Direct Network 走 7444 端口的 HTTP，令牌写在链接里。媒体仍用 DTLS-SRTP。这一版还不经过 Tailscale。",
  dlEyebrow: "安装包",
  dlTitle: "到 GitHub Releases 下载",
  dlPending: "正在获取最新版本…",
  dlNone: "安装包将发布在 GitHub Releases。目前还没有可用版本。",
  dlReady: "最新版本 {tag}。",
  dlError: "暂时无法读取 GitHub Releases，请直接打开版本页。",
  dlMac: "支持 Apple Silicon 与 Intel。首次打开后请授予辅助功能权限。",
  dlWin: "提供 x64 与 ARM64 安装包。开启捕获后，Ctrl+Space、CapsLock、Ctrl+W 等快捷键会送到被控端。",
  dlLinux:
    "提供 amd64 与 ARM64。WebKitGTK 的 WebRTC/HEVC 不如 Chromium。X11 能抓住被系统截走的快捷键；Wayland 受合成器限制。",
  dlMacBtn: "下载 macOS",
  dlWinX64Btn: "下载 Windows x64",
  dlWinArmBtn: "下载 Windows ARM64",
  dlLinuxX64Btn: "下载 Linux amd64",
  dlLinuxArmBtn: "下载 Linux ARM64",
  dlAll: "查看全部版本",
  statusEyebrow: "进度",
  statusTitle: "三个平台都能捕获按键。下一步是指针锁定",
  statusConnect: "连接界面、会话窗口、系统全屏",
  statusCapture: "macOS、Windows、Linux 按键捕获",
  statusPointer: "指针锁定 / 独占光标",
  footerNote:
    "独立客户端。通过网络加载被控端页面，不包含 TailRemote 源码。TailRemote 本身采用 AGPL-3.0。",
  licenses: "第三方许可",
  missingTitle: "找不到这个页面",
  missingBody: "链接可能有误，或页面已经搬走。",
  missingHome: "回到首页",
  title: "TailRemote Desktop",
  missingDocTitle: "404 · TailRemote Desktop",
};

const en = {
  skip: "Skip to content",
  navWhy: "Why native",
  navStart: "Get started",
  navDownload: "Download",
  lang: "Language",
  langSystem: "Follow system",
  langZh: "中文",
  langEn: "English",
  eyebrow: "LAN remote",
  heroTitle: "The missing piece of TailRemote",
  heroLede:
    "TailRemote already has a browser viewer. Desktop turns the same session into a real remote-control surface: system fullscreen, shortcuts that stay with the host, and an IME that follows you.",
  download: "Download",
  source: "Source code",
  heroNote: "Free · MIT · macOS / Windows / Linux",
  mockLede: "Full screen, shortcuts, and the way you type all go with you.",
  mockConnect: "Connect",
  whyEyebrow: "What a browser cannot do",
  whyTitle: "Remote control has to leave the browser",
  whyFsTitle: "System fullscreen",
  whyFsBody:
    "HTML fullscreen still shows browser chrome, and Escape exits it. Desktop uses OS fullscreen so the session fills the display.",
  whyKeyTitle: "Shortcuts reach the host",
  whyKeyBody:
    "Cmd/Ctrl+W, refresh, find, and similar chords never leave the local browser. After you lock onto a session, those keys go to the other machine.",
  whyImeTitle: "IME stays with you",
  whyImeBody:
    "Switching Chinese/English, Hangul, or Japanese composition is handled by the local OS, so the remote IME never sees the keys. Capture sends those shortcuts to the host.",
  startEyebrow: "Three steps",
  startTitle: "Turn on Direct Network, then paste the link",
  step1Title: "Enable LAN on the host",
  step1Body:
    "Run tailremote direct on and copy the Direct Network URL. The default port is 7444.",
  step2Title: "Connect from Desktop",
  step2Body:
    "Paste the link. The app opens a session window and loads the host’s existing web viewer.",
  step3Title: "Lock input and work",
  step3Body:
    "On macOS, allow TailRemote Desktop in System Settings → Privacy & Security → Accessibility, then quit and reopen. Release capture locally with Ctrl+Alt+Backspace.",
  stackEyebrow: "How it is built",
  stackTitle: "A thin shell. The picture stays on the host",
  stackNativeTitle: "System WebView",
  stackNativeBody:
    "Tauri 2 uses WKWebView, WebView2, and WebKitGTK. No bundled Chrome, so the installer stays small. Video still uses the host’s WebRTC + HEVC path.",
  stackLanTitle: "LAN direct",
  stackLanBody:
    "Direct Network is plain HTTP on port 7444, with the token in the URL. Media still uses DTLS-SRTP. This client does not talk Tailscale yet.",
  dlEyebrow: "Installers",
  dlTitle: "Download from GitHub Releases",
  dlPending: "Checking the latest release…",
  dlNone: "Installers will land on GitHub Releases. None are published yet.",
  dlReady: "Latest version {tag}.",
  dlError: "Could not read GitHub Releases. Open the releases page instead.",
  dlMac: "Apple Silicon and Intel. Grant Accessibility after first launch.",
  dlWin:
    "x64 and ARM64 installers. With capture on, Ctrl+Space, CapsLock, Ctrl+W, and similar chords go to the host.",
  dlLinux:
    "amd64 and ARM64. WebKitGTK’s WebRTC/HEVC path is weaker than Chromium. X11 grabs stolen shortcuts; Wayland is limited by the compositor.",
  dlMacBtn: "Download for macOS",
  dlWinX64Btn: "Download Windows x64",
  dlWinArmBtn: "Download Windows ARM64",
  dlLinuxX64Btn: "Download Linux amd64",
  dlLinuxArmBtn: "Download Linux ARM64",
  dlAll: "All releases",
  statusEyebrow: "Status",
  statusTitle: "Key capture is on all three platforms. Pointer lock is next",
  statusConnect: "Connect UI, session window, system fullscreen",
  statusCapture: "Key capture on macOS, Windows, and Linux",
  statusPointer: "Pointer lock / exclusive cursor",
  footerNote:
    "Independent viewer. It loads the host’s web UI over the network and does not vendor TailRemote source. TailRemote itself is AGPL-3.0.",
  licenses: "Third-party licenses",
  missingTitle: "This page is missing",
  missingBody: "The link may be wrong, or the page has moved.",
  missingHome: "Back to home",
  title: "TailRemote Desktop",
  missingDocTitle: "404 · TailRemote Desktop",
};

const tables = { zh, en };

function loadPref() {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (raw === "zh" || raw === "en" || raw === "system") return raw;
  } catch {
    /* private mode */
  }
  return "system";
}

function systemLang() {
  const candidates = [...(navigator.languages ?? []), navigator.language];
  for (const item of candidates) {
    if (!item) continue;
    const lower = item.toLowerCase();
    if (lower.startsWith("zh")) return "zh";
    if (lower.startsWith("en")) return "en";
  }
  return "en";
}

function resolveLang(pref) {
  return pref === "system" ? systemLang() : pref;
}

let currentPref = loadPref();
let currentLang = resolveLang(currentPref);
let releaseState = { kind: "pending", tag: "" };

function t(key, vars) {
  let text = tables[currentLang][key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(value);
    }
  }
  return text;
}

function applyDom() {
  document.documentElement.lang = currentLang === "zh" ? "zh-CN" : "en";
  document.title = document.body.classList.contains("not-found")
    ? t("missingDocTitle")
    : t("title");
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key && key in zh) el.textContent = t(key);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria");
    if (key && key in zh) el.setAttribute("aria-label", t(key));
  });
  const langBtn = document.querySelector("#lang-btn");
  if (langBtn) {
    langBtn.textContent =
      currentPref === "system"
        ? t("langSystem")
        : currentPref === "zh"
          ? t("langZh")
          : t("langEn");
  }
  document.querySelectorAll("[data-lang]").forEach((button) => {
    button.setAttribute("aria-selected", String(button.dataset.lang === currentPref));
  });
  renderReleaseStatus();
}

function renderReleaseStatus() {
  const status = document.querySelector("#release-status");
  if (!status) return;
  if (releaseState.kind === "pending") status.textContent = t("dlPending");
  else if (releaseState.kind === "none") status.textContent = t("dlNone");
  else if (releaseState.kind === "ready") status.textContent = t("dlReady", { tag: releaseState.tag });
  else status.textContent = t("dlError");
}

function setPref(pref) {
  currentPref = pref;
  currentLang = resolveLang(pref);
  try {
    localStorage.setItem(PREF_KEY, pref);
  } catch {
    /* private mode */
  }
  applyDom();
}

function closeLangMenu() {
  const langMenu = document.querySelector("#lang-menu");
  const langBtn = document.querySelector("#lang-btn");
  if (!langMenu || !langBtn) return;
  langMenu.hidden = true;
  langBtn.setAttribute("aria-expanded", "false");
}

function detectPlatform() {
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) return "windows";
  if (/Linux/i.test(ua) && !/Android/i.test(ua)) return "linux";
  if (/Mac/i.test(ua)) return "macos";
  return "";
}

async function detectArch() {
  if (navigator.userAgentData?.getHighEntropyValues) {
    try {
      const { architecture } = await navigator.userAgentData.getHighEntropyValues(["architecture"]);
      if (architecture === "arm") return "arm64";
      if (architecture === "x86") return "x64";
    } catch {
      // Fall through to the user-agent string.
    }
  }
  return /aarch64|arm64|armv8/i.test(navigator.userAgent) ? "arm64" : "x64";
}

function classifyAsset(name) {
  const lower = name.toLowerCase();
  if (/\.(dmg|pkg)$/.test(lower) || /macos|darwin|\.app\.tar/.test(lower)) {
    return "macos";
  }
  if (/\.(msi|exe)$/.test(lower) || /windows|win64|nsis/.test(lower)) return "windows";
  if (/\.(deb|rpm|appimage)$/.test(lower) || /linux|ubuntu/.test(lower)) return "linux";
  return "";
}

function assetArch(name) {
  const lower = name.toLowerCase();
  if (/arm64|aarch64/.test(lower)) return "arm64";
  if (/x64|x86_64|amd64|win64/.test(lower)) return "x64";
  return "";
}

function assetRank(name) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".dmg") || lower.endsWith("-setup.exe") || lower.endsWith(".appimage")) return 0;
  if (lower.endsWith(".msi") || lower.endsWith(".deb")) return 1;
  return 2;
}

function pickAssets(assets) {
  const picked = {
    macos: null,
    "windows-x64": null,
    "windows-arm64": null,
    "linux-x64": null,
    "linux-arm64": null,
  };
  const ranked = [...assets].sort((a, b) => assetRank(a.name) - assetRank(b.name));
  for (const asset of ranked) {
    const platform = classifyAsset(asset.name);
    if (platform === "macos" && !picked.macos) {
      picked.macos = asset;
      continue;
    }
    const arch = assetArch(asset.name);
    const key = platform && arch ? `${platform}-${arch}` : "";
    if (key && key in picked && !picked[key]) picked[key] = asset;
  }
  return picked;
}

function currentAsset(picked, platform, arch) {
  if (platform === "macos") return picked.macos;
  if (platform === "windows" || platform === "linux") {
    return picked[`${platform}-${arch}`] || picked[`${platform}-x64`];
  }
  return null;
}

async function loadRelease() {
  const status = document.querySelector("#release-status");
  if (!status) return;

  const platform = detectPlatform();
  if (platform) {
    document
      .querySelector(`.download-card[data-platform="${platform}"]`)
      ?.classList.add("is-current");
  }

  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (response.status === 404) {
      releaseState = { kind: "none", tag: "" };
      renderReleaseStatus();
      return;
    }
    if (!response.ok) throw new Error(String(response.status));
    const release = await response.json();
    const tag = release.tag_name || "";
    releaseState = { kind: "ready", tag };
    renderReleaseStatus();
    const picked = pickAssets(release.assets || []);
    document.querySelectorAll(".download-link").forEach((link) => {
      const asset = picked[link.dataset.asset];
      if (asset?.browser_download_url) {
        link.href = asset.browser_download_url;
      } else if (release.html_url) {
        link.href = release.html_url;
      }
    });
    const hero = document.querySelector("#hero-download");
    const current = currentAsset(picked, platform, await detectArch());
    if (hero && current?.browser_download_url) {
      hero.href = current.browser_download_url;
    }
    const all = document.querySelector("#all-releases");
    if (all && release.html_url) all.href = release.html_url;
  } catch {
    releaseState = { kind: "error", tag: "" };
    renderReleaseStatus();
    document.querySelectorAll(".download-link, #all-releases, #hero-download").forEach((link) => {
      if (link.id === "hero-download") return;
      link.href = RELEASES;
    });
  }
}

window.addEventListener("DOMContentLoaded", () => {
  applyDom();
  void loadRelease();

  window.addEventListener("languagechange", () => {
    if (currentPref !== "system") return;
    currentLang = systemLang();
    applyDom();
  });

  const langBtn = document.querySelector("#lang-btn");
  const langMenu = document.querySelector("#lang-menu");

  langBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!langMenu) return;
    const open = langMenu.hidden;
    langMenu.hidden = !open;
    langBtn.setAttribute("aria-expanded", String(open));
  });

  langMenu?.querySelectorAll("[data-lang]").forEach((button) => {
    button.addEventListener("click", () => {
      setPref(button.dataset.lang);
      closeLangMenu();
    });
  });

  document.addEventListener("click", () => closeLangMenu());
});
