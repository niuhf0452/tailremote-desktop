//! Global shortcut that toggles session keyboard capture.
//!
//! Default: Control+Alt+Shift+F8. That chord avoids common OS shortcuts
//! (Cmd/Ctrl+letter, Alt+Tab, Ctrl+Alt+F-keys without Shift) and editor keys
//! (F8 alone, Ctrl/Cmd+Shift+P, and similar).

use std::str::FromStr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::session::{self, SESSION_LABEL, SessionState};

pub const DEFAULT_ACCELERATOR: &str = "Control+Alt+Shift+F8";

struct CaptureHotkeyState {
    accelerator: String,
    paused: bool,
}

static STATE: Mutex<CaptureHotkeyState> = Mutex::new(CaptureHotkeyState {
    accelerator: String::new(),
    paused: false,
});
static LAST_TOGGLE: Mutex<Option<Instant>> = Mutex::new(None);

fn state() -> std::sync::MutexGuard<'static, CaptureHotkeyState> {
    STATE.lock().unwrap_or_else(|err| err.into_inner())
}

pub fn current_accelerator() -> String {
    let guard = state();
    if guard.accelerator.is_empty() {
        DEFAULT_ACCELERATOR.into()
    } else {
        guard.accelerator.clone()
    }
}

pub fn validate_accelerator(raw: &str) -> Result<String, String> {
    let accelerator = raw.trim();
    if accelerator.is_empty() {
        return Err("i18n:shortcut_invalid".into());
    }
    let parsed = tauri_plugin_global_shortcut::Shortcut::from_str(accelerator)
        .map_err(|_| "i18n:shortcut_invalid".to_string())?;
    let mods = parsed.mods;
    let has_ctrl = mods.contains(tauri_plugin_global_shortcut::Modifiers::CONTROL);
    let has_alt = mods.contains(tauri_plugin_global_shortcut::Modifiers::ALT);
    let has_super = mods.contains(tauri_plugin_global_shortcut::Modifiers::SUPER);
    if !has_ctrl && !has_alt && !has_super {
        return Err("i18n:shortcut_need_mod".into());
    }
    if parsed.key == tauri_plugin_global_shortcut::Code::Backspace
        && has_ctrl
        && has_alt
        && !has_super
    {
        return Err("i18n:shortcut_conflict".into());
    }
    Ok(accelerator.to_string())
}

fn unregister_current(app: &AppHandle) {
    let current = current_accelerator();
    let _ = app.global_shortcut().unregister(current.as_str());
}

fn register_current(app: &AppHandle) -> Result<(), String> {
    let accelerator = current_accelerator();
    app.global_shortcut()
        .on_shortcut(accelerator.as_str(), |app, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                request_toggle(app);
            }
        })
        .map_err(|_| "i18n:shortcut_register".to_string())
}

pub fn register_default(app: &AppHandle) -> Result<(), String> {
    {
        let mut guard = state();
        if guard.accelerator.is_empty() {
            guard.accelerator = DEFAULT_ACCELERATOR.into();
        }
        guard.paused = false;
    }
    register_current(app)
}

pub fn set_accelerator(app: &AppHandle, raw: &str) -> Result<String, String> {
    let accelerator = validate_accelerator(raw)?;
    unregister_current(app);
    {
        let mut guard = state();
        guard.accelerator = accelerator.clone();
        guard.paused = false;
    }
    register_current(app)?;
    Ok(accelerator)
}

pub fn pause(app: &AppHandle) {
    unregister_current(app);
    state().paused = true;
}

pub fn resume(app: &AppHandle) -> Result<(), String> {
    let paused = state().paused;
    if !paused {
        return Ok(());
    }
    state().paused = false;
    register_current(app)
}

pub fn request_toggle(app: &AppHandle) {
    if state().paused {
        return;
    }
    if let Ok(mut last) = LAST_TOGGLE.lock() {
        if last.is_some_and(|at| at.elapsed() < Duration::from_millis(250)) {
            return;
        }
        *last = Some(Instant::now());
    }

    let app = app.clone();
    let handle = app.clone();
    let _ = handle.run_on_main_thread(move || {
        toggle_now(&app);
    });
}

fn toggle_now(app: &AppHandle) {
    if app.get_webview_window(SESSION_LABEL).is_none() {
        return;
    }
    let enabled = app
        .try_state::<Mutex<SessionState>>()
        .and_then(|state| state.lock().ok().map(|session| session.capture.is_enabled()))
        .unwrap_or(false);
    match session::set_capture(app, !enabled) {
        Ok(next) => {
            let _ = app.emit("capture-changed", next);
        }
        Err(err) => {
            let _ = app.emit("capture-error", err);
        }
    }
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
pub fn matches_web(code: &str, modifiers: u8) -> bool {
    use crate::input::{MOD_ALT, MOD_CTRL, MOD_META, MOD_SHIFT};
    let Ok(parsed) = tauri_plugin_global_shortcut::Shortcut::from_str(&current_accelerator()) else {
        return false;
    };
    if format!("{:?}", parsed.key) != code {
        return false;
    }
    let mods = parsed.mods;
    let ctrl = modifiers & MOD_CTRL != 0;
    let alt = modifiers & MOD_ALT != 0;
    let shift = modifiers & MOD_SHIFT != 0;
    let meta = modifiers & MOD_META != 0;
    ctrl == mods.contains(tauri_plugin_global_shortcut::Modifiers::CONTROL)
        && alt == mods.contains(tauri_plugin_global_shortcut::Modifiers::ALT)
        && shift == mods.contains(tauri_plugin_global_shortcut::Modifiers::SHIFT)
        && meta == mods.contains(tauri_plugin_global_shortcut::Modifiers::SUPER)
}

#[cfg(target_os = "macos")]
pub fn matches_macos(keycode: u16, flags: u64) -> bool {
    let Ok(parsed) = tauri_plugin_global_shortcut::Shortcut::from_str(&current_accelerator()) else {
        return false;
    };
    let Some(expected) = macos_keycode(parsed.key) else {
        return false;
    };
    if keycode != expected {
        return false;
    }
    let mods = parsed.mods;
    let ctrl = flags & 0x0004_0000 != 0; // CGEventFlagControl
    let alt = flags & 0x0008_0000 != 0; // CGEventFlagAlternate
    let shift = flags & 0x0002_0000 != 0; // CGEventFlagShift
    let meta = flags & 0x0010_0000 != 0; // CGEventFlagCommand
    ctrl == mods.contains(tauri_plugin_global_shortcut::Modifiers::CONTROL)
        && alt == mods.contains(tauri_plugin_global_shortcut::Modifiers::ALT)
        && shift == mods.contains(tauri_plugin_global_shortcut::Modifiers::SHIFT)
        && meta == mods.contains(tauri_plugin_global_shortcut::Modifiers::SUPER)
}

#[cfg(target_os = "macos")]
fn macos_keycode(code: tauri_plugin_global_shortcut::Code) -> Option<u16> {
    use tauri_plugin_global_shortcut::Code::*;
    Some(match code {
        KeyA => 0x00,
        KeyS => 0x01,
        KeyD => 0x02,
        KeyF => 0x03,
        KeyH => 0x04,
        KeyG => 0x05,
        KeyZ => 0x06,
        KeyX => 0x07,
        KeyC => 0x08,
        KeyV => 0x09,
        KeyB => 0x0B,
        KeyQ => 0x0C,
        KeyW => 0x0D,
        KeyE => 0x0E,
        KeyR => 0x0F,
        KeyY => 0x10,
        KeyT => 0x11,
        Digit1 => 0x12,
        Digit2 => 0x13,
        Digit3 => 0x14,
        Digit4 => 0x15,
        Digit6 => 0x16,
        Digit5 => 0x17,
        Equal => 0x18,
        Digit9 => 0x19,
        Digit7 => 0x1A,
        Minus => 0x1B,
        Digit8 => 0x1C,
        Digit0 => 0x1D,
        BracketRight => 0x1E,
        KeyO => 0x1F,
        KeyU => 0x20,
        BracketLeft => 0x21,
        KeyI => 0x22,
        KeyP => 0x23,
        Enter => 0x24,
        KeyL => 0x25,
        KeyJ => 0x26,
        Quote => 0x27,
        KeyK => 0x28,
        Semicolon => 0x29,
        Backslash => 0x2A,
        Comma => 0x2B,
        Slash => 0x2C,
        KeyN => 0x2D,
        KeyM => 0x2E,
        Period => 0x2F,
        Tab => 0x30,
        Space => 0x31,
        Backquote => 0x32,
        Backspace => 0x33,
        Escape => 0x35,
        F17 => 0x40,
        NumpadDecimal => 0x41,
        NumpadMultiply => 0x43,
        NumpadAdd => 0x45,
        NumLock => 0x47,
        NumpadDivide => 0x4B,
        NumpadEnter => 0x4C,
        NumpadSubtract => 0x4E,
        NumpadEqual => 0x51,
        Numpad0 => 0x52,
        Numpad1 => 0x53,
        Numpad2 => 0x54,
        Numpad3 => 0x55,
        Numpad4 => 0x56,
        Numpad5 => 0x57,
        Numpad6 => 0x58,
        Numpad7 => 0x59,
        F18 => 0x4F,
        F19 => 0x50,
        Numpad8 => 0x5B,
        Numpad9 => 0x5C,
        F20 => 0x5A,
        F5 => 0x60,
        F6 => 0x61,
        F7 => 0x62,
        F3 => 0x63,
        F8 => 0x64,
        F9 => 0x65,
        F11 => 0x67,
        F13 => 0x69,
        F16 => 0x6A,
        F14 => 0x6B,
        F10 => 0x6D,
        F12 => 0x6F,
        F15 => 0x71,
        Home => 0x73,
        PageUp => 0x74,
        Delete => 0x75,
        F4 => 0x76,
        End => 0x77,
        F2 => 0x78,
        PageDown => 0x79,
        F1 => 0x7A,
        ArrowLeft => 0x7B,
        ArrowRight => 0x7C,
        ArrowDown => 0x7D,
        ArrowUp => 0x7E,
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::{validate_accelerator, DEFAULT_ACCELERATOR};

    #[test]
    fn default_shortcut_is_valid() {
        assert_eq!(
            validate_accelerator(DEFAULT_ACCELERATOR).unwrap(),
            DEFAULT_ACCELERATOR
        );
    }

    #[test]
    fn rejects_release_chord() {
        assert!(validate_accelerator("Control+Alt+Backspace").is_err());
    }

    #[test]
    fn rejects_unmodified_key() {
        assert!(validate_accelerator("F8").is_err());
    }
}

#[cfg(test)]
mod steal_tests {
    use crate::input::{is_stolen_shortcut, MOD_ALT, MOD_CTRL, MOD_META};

    #[test]
    fn eats_ime_and_browser_chords() {
        assert!(is_stolen_shortcut("CapsLock", 0));
        assert!(is_stolen_shortcut("Space", MOD_CTRL));
        assert!(is_stolen_shortcut("Space", MOD_META));
        assert!(is_stolen_shortcut("Lang1", 0));
        assert!(is_stolen_shortcut("Escape", 0));
        assert!(is_stolen_shortcut("KeyW", MOD_CTRL));
        assert!(is_stolen_shortcut("F4", MOD_ALT));
        assert!(is_stolen_shortcut("Tab", MOD_ALT));
        assert!(!is_stolen_shortcut("KeyA", 0));
        assert!(!is_stolen_shortcut("Space", 0));
    }
}
