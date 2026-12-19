//! Linux: shortcut inhibit + seat keyboard grab.
//!
//! Wayland: zwp_keyboard_shortcuts_inhibit_unstable_v1 so the compositor
//! does not steal Super/Alt chords, plus a seat grab on the session surface.
//! X11: XGrabKeyboard on the session window.
//! Disable ibus/fcitx on that window (or set XKB group 0) while captured.

pub fn enable(_app: &tauri::AppHandle) -> Result<(), String> {
    // TODO: Wayland KeyboardShortcutsInhibit + wl_keyboard grab
    // TODO: X11 XGrabKeyboard fallback
    Err("Linux keyboard capture is not implemented yet".into())
}

pub fn disable() {}

pub fn set_session_focused(_focused: bool) {}
