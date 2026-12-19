import { invoke } from "@tauri-apps/api/core";

const RECENT_KEY = "tailremote.recent";
const MAX_RECENT = 8;

const addressEl = document.querySelector<HTMLInputElement>("#address");
const formEl = document.querySelector<HTMLFormElement>("#connect-form");
const previewEl = document.querySelector<HTMLElement>("#preview");
const errorEl = document.querySelector<HTMLElement>("#error");
const sessionCard = document.querySelector<HTMLElement>(".session");
const sessionUrlEl = document.querySelector<HTMLElement>("#session-url");
const sessionStatusEl = document.querySelector<HTMLElement>("#session-status");
const recentWrap = document.querySelector<HTMLElement>("#recent-wrap");
const recentEl = document.querySelector<HTMLUListElement>("#recent");
const releaseHintEl = document.querySelector<HTMLElement>("#release-hint");

let fullscreen = false;
let capture = false;

function setError(message: string | null) {
  if (!errorEl) return;
  errorEl.hidden = !message;
  errorEl.textContent = message ?? "";
}

function recentUrls(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveRecent(url: string) {
  const next = [url, ...recentUrls().filter((item) => item !== url)].slice(
    0,
    MAX_RECENT,
  );
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  renderRecent();
}

function renderRecent() {
  if (!recentEl || !recentWrap) return;
  const items = recentUrls();
  recentWrap.hidden = items.length === 0;
  recentEl.replaceChildren(
    ...items.map((url) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "link";
      button.textContent = url;
      button.addEventListener("click", () => {
        if (addressEl) addressEl.value = url;
        void refreshPreview();
      });
      const li = document.createElement("li");
      li.append(button);
      return li;
    }),
  );
}

async function refreshPreview() {
  if (!addressEl || !previewEl) return;
  const address = addressEl.value.trim();
  if (!address) {
    previewEl.hidden = true;
    return;
  }
  try {
    const url = await invoke<string>("normalize_target", { address });
    previewEl.hidden = false;
    previewEl.textContent = url;
    setError(null);
  } catch (err) {
    previewEl.hidden = true;
    setError(String(err));
  }
}

function captureButton() {
  return document.querySelector<HTMLButtonElement>("#capture");
}

function setCaptureUi(enabled: boolean, error?: string) {
  capture = enabled;
  const button = captureButton();
  if (button) button.textContent = enabled ? "关闭按键捕获" : "启用按键捕获";
  if (!sessionStatusEl) return;
  if (error) {
    sessionStatusEl.textContent = error;
    return;
  }
  sessionStatusEl.textContent = enabled
    ? `已拦截本机输入法快捷键（Ctrl+Space、CapsLock 等）并发送到被控端。本地退出：${releaseHintEl?.textContent ?? "Ctrl+Alt+Backspace"}`
    : "按键捕获未开启。会话窗口在前台时才会拦截输入法快捷键。";
}

async function enableCapture() {
  try {
    const enabled = await invoke<boolean>("set_input_capture", { enabled: true });
    setCaptureUi(enabled);
  } catch (err) {
    setCaptureUi(false, String(err));
  }
}

function showSession(url: string) {
  if (!sessionCard || !sessionUrlEl) return;
  sessionCard.hidden = false;
  sessionUrlEl.textContent = url;
  sessionStatusEl &&
    (sessionStatusEl.textContent = "会话窗口已打开，正在加载被控端网站。");
}

async function connect(address: string) {
  setError(null);
  const url = await invoke<string>("open_session", { address });
  saveRecent(url);
  showSession(url);
  fullscreen = false;
  capture = false;
  await enableCapture();
}

window.addEventListener("DOMContentLoaded", () => {
  renderRecent();
  void invoke<string>("release_chord")
    .then((hint) => {
      if (releaseHintEl) releaseHintEl.textContent = hint;
    })
    .catch(() => {
      /* Vite in a normal browser has no Tauri IPC. */
    });

  addressEl?.addEventListener("input", () => void refreshPreview());

  formEl?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!addressEl) return;
    void connect(addressEl.value).catch((err) => {
      setError(String(err));
    });
  });

  document.querySelector("#fullscreen")?.addEventListener("click", () => {
    fullscreen = !fullscreen;
    void invoke("set_session_fullscreen", { enabled: fullscreen }).catch(
      (err) => {
        fullscreen = !fullscreen;
        setError(String(err));
      },
    );
  });

  captureButton()?.addEventListener("click", () => {
    const next = !capture;
    void invoke<boolean>("set_input_capture", { enabled: next })
      .then((enabled) => setCaptureUi(enabled))
      .catch((err) => {
        if (next) setCaptureUi(false, String(err));
        else setError(String(err));
      });
  });

  document.querySelector("#disconnect")?.addEventListener("click", () => {
    void invoke("close_session");
    if (sessionCard) sessionCard.hidden = true;
    fullscreen = false;
    setCaptureUi(false);
  });
});
