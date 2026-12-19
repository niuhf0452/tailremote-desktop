import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  applyDom,
  langPref,
  refreshSystemLang,
  setPref,
  t,
  translateError,
  type LangPref,
} from "./i18n";
import {
  DEFAULT_CHORD,
  accelerator,
  chordFromEvent,
  formatChord,
  loadChord,
  saveChord,
  validateChord,
  type Chord,
} from "./shortcut";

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
const toggleHintEl = document.querySelector<HTMLElement>("#toggle-hint");
const langBtn = document.querySelector<HTMLButtonElement>("#lang-btn");
const langMenu = document.querySelector<HTMLElement>("#lang-menu");
const shortcutValueEl = document.querySelector<HTMLElement>("#shortcut-value");
const shortcutStatusEl = document.querySelector<HTMLElement>("#shortcut-status");
const shortcutChangeBtn = document.querySelector<HTMLButtonElement>("#shortcut-change");
const shortcutResetBtn = document.querySelector<HTMLButtonElement>("#shortcut-reset");
const versionEl = document.querySelector<HTMLElement>("#app-version");

let fullscreen = false;
let capture = false;
let sessionOpen = false;
let lastCaptureError: string | null = null;
let chord = loadChord();
let recording = false;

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
    setError(translateError(err));
  }
}

function captureButton() {
  return document.querySelector<HTMLButtonElement>("#capture");
}

function setCaptureUi(enabled: boolean, error?: string) {
  capture = enabled;
  lastCaptureError = error ?? null;
  const button = captureButton();
  if (button) button.textContent = enabled ? t("captureOff") : t("captureOn");
  if (!sessionStatusEl) return;
  if (error) {
    sessionStatusEl.textContent = error;
    return;
  }
  if (!sessionOpen) {
    sessionStatusEl.textContent = "";
    return;
  }
  sessionStatusEl.textContent = enabled
    ? t("captureActive", {
        release: releaseHintEl?.textContent ?? "Ctrl+Alt+Backspace",
        toggle: formatChord(chord),
      })
    : t("captureIdle");
}

function renderShortcut() {
  const label = formatChord(chord);
  if (shortcutValueEl) shortcutValueEl.textContent = label;
  if (toggleHintEl) toggleHintEl.textContent = label;
}

function setShortcutStatus(message: string | null) {
  if (!shortcutStatusEl) return;
  shortcutStatusEl.hidden = !message;
  shortcutStatusEl.textContent = message ?? "";
}

function renderLangButton() {
  if (!langBtn) return;
  const pref = langPref();
  langBtn.textContent =
    pref === "system" ? t("langSystem") : pref === "zh" ? t("langZh") : t("langEn");
  langMenu?.querySelectorAll<HTMLButtonElement>("[data-lang]").forEach((button) => {
    button.setAttribute("aria-selected", String(button.dataset.lang === pref));
  });
}

function refreshUi() {
  applyDom();
  renderLangButton();
  renderShortcut();
  if (recording) {
    if (shortcutChangeBtn) shortcutChangeBtn.textContent = t("shortcutRecording");
    setShortcutStatus(t("shortcutRecording"));
  } else if (shortcutChangeBtn) {
    shortcutChangeBtn.textContent = t("shortcutChange");
  }
  if (sessionOpen) {
    setCaptureUi(capture, lastCaptureError ?? undefined);
  } else {
    const button = captureButton();
    if (button) button.textContent = t("captureOn");
  }
  if (addressEl?.value.trim()) void refreshPreview();
}

function inTauri() {
  return "__TAURI_INTERNALS__" in window;
}

function renderVersion(version: string) {
  if (!versionEl) return;
  const trimmed = version.trim();
  versionEl.hidden = !trimmed;
  versionEl.textContent = trimmed ? `v${trimmed.replace(/^v/i, "")}` : "";
}

async function loadVersion() {
  if (inTauri()) {
    try {
      renderVersion(await getVersion());
      return;
    } catch {
      /* Fall through to the frontend package version. */
    }
  }
  renderVersion(__APP_VERSION__);
}

async function registerChord(next: Chord) {
  const problem = validateChord(next);
  if (problem) throw new Error(`i18n:${problem}`);
  if (!inTauri()) return;
  try {
    await invoke("set_capture_shortcut", { shortcut: accelerator(next) });
  } catch (err) {
    const raw = String(err);
    if (raw.includes("i18n:")) throw err;
    throw new Error("i18n:shortcut_register");
  }
}

async function enableCapture() {
  try {
    const enabled = await invoke<boolean>("set_input_capture", { enabled: true });
    setCaptureUi(enabled);
  } catch (err) {
    setCaptureUi(false, translateError(err));
  }
}

function showSession(url: string) {
  if (!sessionCard || !sessionUrlEl) return;
  sessionOpen = true;
  sessionCard.hidden = false;
  sessionUrlEl.textContent = url;
  sessionStatusEl && (sessionStatusEl.textContent = t("sessionOpening"));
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

function closeLangMenu() {
  if (!langMenu || !langBtn) return;
  langMenu.hidden = true;
  langBtn.setAttribute("aria-expanded", "false");
}

async function stopRecording(restore: boolean) {
  recording = false;
  if (shortcutChangeBtn) shortcutChangeBtn.textContent = t("shortcutChange");
  setShortcutStatus(null);
  if (restore) {
    if (!inTauri()) return;
    try {
      await invoke("resume_capture_shortcut");
    } catch {
      /* Ignore resume failures after cancel. */
    }
  }
}

window.addEventListener("DOMContentLoaded", () => {
  refreshUi();
  renderRecent();
  void loadVersion();

  void invoke<string>("release_chord")
    .then((hint) => {
      if (releaseHintEl) releaseHintEl.textContent = hint;
    })
    .catch(() => {
      /* Vite in a normal browser has no Tauri IPC. */
    });

  void registerChord(chord).catch(() => {
    /* Browser preview or first-run register failure; keep showing the saved chord. */
  });

  void listen<boolean>("capture-changed", (event) => {
    setCaptureUi(event.payload);
  }).catch(() => {});

  void listen<string>("capture-error", (event) => {
    setCaptureUi(false, translateError(event.payload));
  }).catch(() => {});

  window.addEventListener("languagechange", () => {
    refreshSystemLang();
    refreshUi();
  });

  langBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!langMenu) return;
    const open = langMenu.hidden;
    langMenu.hidden = !open;
    langBtn.setAttribute("aria-expanded", String(open));
  });

  langMenu?.querySelectorAll<HTMLButtonElement>("[data-lang]").forEach((button) => {
    button.addEventListener("click", () => {
      const pref = button.dataset.lang as LangPref;
      setPref(pref);
      refreshUi();
      closeLangMenu();
    });
  });

  document.addEventListener("click", () => closeLangMenu());

  document.querySelector("#repo-link")?.addEventListener("click", (event) => {
    if (!inTauri()) return;
    event.preventDefault();
    void invoke("open_repo").catch((err) => {
      setError(translateError(err));
    });
  });

  addressEl?.addEventListener("input", () => void refreshPreview());

  formEl?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!addressEl) return;
    void connect(addressEl.value).catch((err) => {
      setError(translateError(err));
    });
  });

  document.querySelector("#fullscreen")?.addEventListener("click", () => {
    fullscreen = !fullscreen;
    void invoke("set_session_fullscreen", { enabled: fullscreen }).catch(
      (err) => {
        fullscreen = !fullscreen;
        setError(translateError(err));
      },
    );
  });

  captureButton()?.addEventListener("click", () => {
    const next = !capture;
    void invoke<boolean>("set_input_capture", { enabled: next })
      .then((enabled) => setCaptureUi(enabled))
      .catch((err) => {
        if (next) setCaptureUi(false, translateError(err));
        else setError(translateError(err));
      });
  });

  document.querySelector("#disconnect")?.addEventListener("click", () => {
    void invoke("close_session");
    if (sessionCard) sessionCard.hidden = true;
    sessionOpen = false;
    fullscreen = false;
    setCaptureUi(false);
  });

  shortcutChangeBtn?.addEventListener("click", () => {
    if (recording) {
      void stopRecording(true);
      return;
    }
    recording = true;
    shortcutChangeBtn.textContent = t("shortcutRecording");
    setShortcutStatus(t("shortcutRecording"));
    if (inTauri()) void invoke("pause_capture_shortcut").catch(() => {});
  });

  shortcutResetBtn?.addEventListener("click", () => {
    void (async () => {
      if (recording) await stopRecording(false);
      try {
        await registerChord(DEFAULT_CHORD);
        chord = { ...DEFAULT_CHORD };
        saveChord(chord);
        renderShortcut();
        setShortcutStatus(null);
        if (sessionOpen) setCaptureUi(capture, lastCaptureError ?? undefined);
      } catch (err) {
        setShortcutStatus(translateError(err));
        try {
          await registerChord(chord);
        } catch {
          /* keep previous */
        }
      }
    })();
  });

  window.addEventListener(
    "keydown",
    (event) => {
      if (!recording) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        void stopRecording(true);
        return;
      }
      const next = chordFromEvent(event);
      if (!next) return;
      const problem = validateChord(next);
      if (problem) {
        setShortcutStatus(t(problem));
        return;
      }
      void (async () => {
        try {
          await registerChord(next);
          chord = next;
          saveChord(chord);
          recording = false;
          if (shortcutChangeBtn) shortcutChangeBtn.textContent = t("shortcutChange");
          setShortcutStatus(null);
          renderShortcut();
          if (sessionOpen) setCaptureUi(capture, lastCaptureError ?? undefined);
        } catch (err) {
          setShortcutStatus(translateError(err));
          if (inTauri()) {
            try {
              await invoke("resume_capture_shortcut");
            } catch {
              /* keep recording so the user can try another chord */
            }
          }
        }
      })();
    },
    true,
  );
});
