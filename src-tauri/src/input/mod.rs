//! Exclusive keyboard capture for a focused session window.
//!
//! The web viewer cannot do this job:
//! - Escape exits HTML fullscreen before it is forwarded
//! - Cmd/Ctrl+W, Cmd+Q, Alt+Tab-class shortcuts are eaten by the browser or OS
//! - Local IME consumes physical keys (Ctrl+Space, CapsLock, 中/英) before JS
//!
//! While capture is on, the platform hook must:
//! 1. Consume matching keys so the local OS never sees them
//! 2. Map them to `KeyboardEvent.code` values
//! 3. Hand them to the session webview via the injected JS bridge
//! 4. Leave a local release chord unmapped so the user can get out
//!
//! Release chord: Ctrl+Alt+Backspace (VNC-style).

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

use tauri::{AppHandle, Manager};

#[cfg(target_os = "linux")]
use linux as platform;
#[cfg(target_os = "macos")]
use macos as platform;
#[cfg(target_os = "windows")]
use windows as platform;

pub const RELEASE_HINT: &str = "Ctrl+Alt+Backspace";

#[derive(Clone, Debug)]
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub struct KeyEvent {
    pub down: bool,
    pub code: String,
    pub modifiers: u8,
    pub repeat: bool,
}

pub const MOD_SHIFT: u8 = 1;
pub const MOD_CTRL: u8 = 2;
pub const MOD_ALT: u8 = 4;
pub const MOD_META: u8 = 8;
#[allow(dead_code)]
pub const MOD_CAPS: u8 = 16;

/// True when the local-only release chord is held (never forwarded).
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub fn is_release_chord(event: &KeyEvent) -> bool {
    event.down
        && event.code == "Backspace"
        && event.modifiers & MOD_CTRL != 0
        && event.modifiers & MOD_ALT != 0
        && event.modifiers & MOD_META == 0
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
pub fn inject_key(app: &AppHandle, event: &KeyEvent) {
    let app = app.clone();
    let event = event.clone();
    let _ = app.clone().run_on_main_thread(move || {
        let Some(window) = app.get_webview_window(crate::session::SESSION_LABEL) else {
            return;
        };
        let action = if event.down { "down" } else { "up" };
        let code = &event.code;
        let modifiers = event.modifiers;
        let repeat = event.repeat;
        let js = format!(
            "window.__trDesktop&&window.__trDesktop.injectKey({action:?},{code:?},{modifiers},{repeat})"
        );
        if let Err(err) = window.eval(js) {
            eprintln!("[capture] inject {code}: {err}");
        }
    });
}

/// Browser, OS, and IME chords that never reach the host unless we eat them.
#[cfg_attr(not(test), allow(dead_code))]
pub fn is_stolen_shortcut(code: &str, modifiers: u8) -> bool {
    let ctrl = modifiers & MOD_CTRL != 0;
    let alt = modifiers & MOD_ALT != 0;
    let meta = modifiers & MOD_META != 0;
    match code {
        "CapsLock" | "Lang1" | "Lang2" => true,
        "Space" if (ctrl && !meta) || meta => true,
        "Escape" | "F5" | "F11" => true,
        "F4" if alt => true,
        "Tab" if alt || meta => true,
        "KeyW" | "KeyQ" | "KeyR" | "KeyT" | "KeyN" | "KeyF" | "KeyL" | "KeyP" | "KeyS" | "KeyG"
            if ctrl && !meta =>
        {
            true
        }
        _ => false,
    }
}

/// Eat the key for the local OS and optionally inject it into the session page.
/// Returns true when the platform hook should drop the event.
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub fn handle_captured_key(app: &AppHandle, event: &KeyEvent) -> bool {
    if crate::shortcut::matches_web(&event.code, event.modifiers) {
        if event.down && !event.repeat {
            crate::shortcut::request_toggle(app);
        }
        return true;
    }
    if is_release_chord(event) {
        let app = app.clone();
        let _ = app.clone().run_on_main_thread(move || {
            if let Ok(enabled) = crate::session::set_capture(&app, false) {
                use tauri::Emitter;
                let _ = app.emit("capture-changed", enabled);
            }
        });
        return true;
    }
    if is_stolen_shortcut(&event.code, event.modifiers) {
        inject_key(app, event);
        return true;
    }
    false
}

pub struct InputCapture {
    enabled: bool,
}

impl Default for InputCapture {
    fn default() -> Self {
        Self { enabled: false }
    }
}

pub fn set_session_focused(focused: bool) {
    platform::set_session_focused(focused);
}

impl InputCapture {
    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    pub fn enable(&mut self, app: &AppHandle) -> Result<(), String> {
        platform::enable(app)?;
        self.enabled = true;
        Ok(())
    }

    pub fn disable(&mut self) {
        platform::disable();
        self.enabled = false;
    }
}

impl Drop for InputCapture {
    fn drop(&mut self) {
        if self.enabled {
            self.disable();
        }
    }
}
