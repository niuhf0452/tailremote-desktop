export type LangPref = "system" | "zh" | "en";
export type Lang = "zh" | "en";

const PREF_KEY = "tailremote.lang";

const zh = {
  eyebrow: "局域网控制端",
  lede: "就像坐在那台电脑前面。全屏铺开，快捷键和打字方式都跟着你过去。",
  url: "URL",
  connect: "连接",
  hint: "粘贴被控端 Direct Network 链接。默认端口 7444。",
  session: "当前会话",
  release: "退出输入捕获",
  toggleCapture: "开关按键捕获",
  fullscreen: "系统全屏",
  captureOn: "启用按键捕获",
  captureOff: "关闭按键捕获",
  disconnect: "断开",
  recent: "最近连接",
  sessionOpening: "会话窗口已打开，正在加载被控端网站。",
  captureActive:
    "已拦截本机输入法和浏览器快捷键（Ctrl+Space、CapsLock、Ctrl+W、Esc 等）并发送到被控端。本地退出：{release}。开关捕获：{toggle}。",
  captureIdle: "按键捕获未开启。会话窗口在前台时才会拦截被系统或浏览器抢走的快捷键。",
  lang: "语言",
  langSystem: "跟随系统",
  langZh: "中文",
  langEn: "English",
  shortcutTitle: "按键捕获快捷键",
  shortcutHint: "用这个快捷键打开或关闭按键捕获。点修改后按下新的组合键，Esc 取消。",
  shortcutCurrent: "当前快捷键",
  shortcutChange: "修改",
  shortcutReset: "恢复默认",
  shortcutRecording: "请按下新的快捷键…",
  empty_address: "请粘贴 Direct Network 链接。",
  unsupported_scheme: "只支持 http 和 https 链接。",
  invalid_address: "地址无效。",
  missing_host: "地址里缺少主机名。",
  set_port: "无法设置默认端口 7444。",
  no_session: "当前没有进行中的会话。",
  session_busy: "会话正忙，请再试一次。",
  navigate_failed: "无法打开这个地址。",
  open_failed: "无法打开会话窗口。",
  fullscreen_failed: "无法切换全屏。",
  ax_permission:
    "需要辅助功能权限才能拦截输入法快捷键。请到系统设置 → 隐私与安全性 → 辅助功能中允许 TailRemote Desktop，然后完全退出并重新打开应用。",
  capture_windows:
    "无法安装 Windows 键盘钩子。请确认没有安全软件拦截低级键盘钩子，然后重新打开会话。",
  capture_linux:
    "无法安装 Linux 按键捕获。X11 会抓取被系统抢走的快捷键；Wayland 只能拦截会话窗口内还能看到的按键。",
  shortcut_invalid: "这个快捷键无法使用。",
  shortcut_need_mod: "请至少加上 Ctrl、Alt 或 Command。",
  shortcut_conflict: "这个组合已用于退出捕获，请换一个。",
  shortcut_register: "无法注册这个快捷键，可能已被系统或其他应用占用。",
  licenseLink: "许可证",
  sourceLink: "源代码",
  open_repo_failed: "无法打开代码库链接。",
} as const;

const en: { [K in keyof typeof zh]: string } = {
  eyebrow: "LAN remote",
  lede: "Like sitting right in front of that computer. Full screen, shortcuts, and the way you type all go with you.",
  url: "URL",
  connect: "Connect",
  hint: "Paste the host Direct Network link. Default port 7444.",
  session: "Current session",
  release: "Release input capture",
  toggleCapture: "Toggle key capture",
  fullscreen: "System fullscreen",
  captureOn: "Enable key capture",
  captureOff: "Disable key capture",
  disconnect: "Disconnect",
  recent: "Recent connections",
  sessionOpening: "Session window is open and loading the host site.",
  captureActive:
    "Local IME and browser shortcuts (Ctrl+Space, CapsLock, Ctrl+W, Esc, and similar) are sent to the host. Release locally with {release}. Toggle capture with {toggle}.",
  captureIdle:
    "Key capture is off. Shortcuts the OS or browser would steal are intercepted only while the session window is in front.",
  lang: "Language",
  langSystem: "Follow system",
  langZh: "中文",
  langEn: "English",
  shortcutTitle: "Key capture shortcut",
  shortcutHint:
    "Use this shortcut to turn key capture on or off. Click Change, then press a new combination. Esc cancels.",
  shortcutCurrent: "Current shortcut",
  shortcutChange: "Change",
  shortcutReset: "Reset",
  shortcutRecording: "Press a new shortcut…",
  empty_address: "Paste the Direct Network URL.",
  unsupported_scheme: "Only http and https URLs are supported.",
  invalid_address: "That address is not valid.",
  missing_host: "The address is missing a host.",
  set_port: "Could not set default port 7444.",
  no_session: "No active session.",
  session_busy: "The session is busy. Try again.",
  navigate_failed: "Could not open that address.",
  open_failed: "Could not open the session window.",
  fullscreen_failed: "Could not change fullscreen.",
  ax_permission:
    "Accessibility permission is required to intercept IME shortcuts. In System Settings → Privacy & Security → Accessibility, allow TailRemote Desktop, then fully quit and reopen the app.",
  capture_windows:
    "Could not install the Windows keyboard hook. Check that security software is not blocking low-level keyboard hooks, then reopen the session.",
  capture_linux:
    "Could not install Linux key capture. On X11, stolen shortcuts are grabbed; on Wayland only keys still visible to the session window can be intercepted.",
  shortcut_invalid: "That shortcut cannot be used.",
  shortcut_need_mod: "Add at least Ctrl, Alt, or Command.",
  shortcut_conflict: "That combination is already used to release capture. Pick another.",
  shortcut_register:
    "Could not register that shortcut. The system or another app may already be using it.",
  licenseLink: "Licenses",
  sourceLink: "Source code",
  open_repo_failed: "Could not open the source repository.",
};

export type MessageKey = keyof typeof zh;

const tables: Record<Lang, Record<MessageKey, string>> = { zh, en };

export function loadPref(): LangPref {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (raw === "zh" || raw === "en" || raw === "system") return raw;
  } catch {
    /* private mode */
  }
  return "system";
}

export function savePref(pref: LangPref) {
  localStorage.setItem(PREF_KEY, pref);
}

export function systemLang(): Lang {
  const candidates = [...(navigator.languages ?? []), navigator.language];
  for (const item of candidates) {
    if (!item) continue;
    const lower = item.toLowerCase();
    if (lower.startsWith("zh")) return "zh";
    if (lower.startsWith("en")) return "en";
  }
  return "en";
}

export function resolveLang(pref: LangPref): Lang {
  return pref === "system" ? systemLang() : pref;
}

let currentPref: LangPref = loadPref();
let currentLang: Lang = resolveLang(currentPref);

export function langPref(): LangPref {
  return currentPref;
}

export function lang(): Lang {
  return currentLang;
}

export function t(key: MessageKey, vars?: Record<string, string>): string {
  let text = tables[currentLang][key];
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(value);
    }
  }
  return text;
}

export function applyDom() {
  document.documentElement.lang = currentLang === "zh" ? "zh-CN" : "en";
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n as MessageKey | undefined;
    if (key && key in zh) el.textContent = t(key);
  });
  document.querySelectorAll<HTMLElement>("[data-i18n-aria]").forEach((el) => {
    const key = el.dataset.i18nAria as MessageKey | undefined;
    if (key && key in zh) el.setAttribute("aria-label", t(key));
  });
}

export function setPref(pref: LangPref) {
  currentPref = pref;
  currentLang = resolveLang(pref);
  savePref(pref);
  applyDom();
}

export function refreshSystemLang() {
  if (currentPref !== "system") return;
  currentLang = systemLang();
  applyDom();
}

export function translateError(err: unknown): string {
  const raw = String(err).replace(/^Error:\s*/i, "");
  const code = raw.startsWith("i18n:") ? raw.slice(5) : raw;
  if (code in zh) return t(code as MessageKey);
  if (raw.startsWith("Invalid address:")) return t("invalid_address");
  if (raw.startsWith("Unsupported URL scheme:")) return t("unsupported_scheme");
  if (raw.startsWith("Could not navigate session:")) return t("navigate_failed");
  if (raw.startsWith("Could not open session window:")) return t("open_failed");
  if (raw.startsWith("Could not change fullscreen:")) return t("fullscreen_failed");
  return raw;
}
