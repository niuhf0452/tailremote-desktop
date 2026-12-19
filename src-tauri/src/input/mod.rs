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

use tauri::AppHandle;

#[cfg(target_os = "linux")]
use linux as platform;
#[cfg(target_os = "macos")]
use macos as platform;
#[cfg(target_os = "windows")]
use windows as platform;

pub const RELEASE_HINT: &str = "Ctrl+Alt+Backspace";

#[derive(Clone, Debug)]
#[allow(dead_code)]
pub struct KeyEvent {
    pub down: bool,
    pub code: String,
    pub modifiers: u8,
    pub repeat: bool,
}

#[allow(dead_code)]
pub const MOD_SHIFT: u8 = 1;
pub const MOD_CTRL: u8 = 2;
pub const MOD_ALT: u8 = 4;
pub const MOD_META: u8 = 8;
#[allow(dead_code)]
pub const MOD_CAPS: u8 = 16;

/// True when the local-only release chord is held (never forwarded).
#[allow(dead_code)]
pub fn is_release_chord(event: &KeyEvent) -> bool {
    event.down
        && event.code == "Backspace"
        && event.modifiers & MOD_CTRL != 0
        && event.modifiers & MOD_ALT != 0
        && event.modifiers & MOD_META == 0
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
