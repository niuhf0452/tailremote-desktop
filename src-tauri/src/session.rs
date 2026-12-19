use std::sync::Mutex;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use url::Url;

use crate::input::InputCapture;

pub const SESSION_LABEL: &str = "session";

pub struct SessionState {
    pub capture: InputCapture,
}

impl Default for SessionState {
    fn default() -> Self {
        Self {
            capture: InputCapture::default(),
        }
    }
}

pub fn open_session(app: &AppHandle, url: Url) -> Result<(), String> {
    let title = url
        .host_str()
        .map(|host| format!("TailRemote — {host}"))
        .unwrap_or_else(|| "TailRemote".into());

    if let Some(window) = app.get_webview_window(SESSION_LABEL) {
        window
            .navigate(url)
            .map_err(|_| "i18n:navigate_failed".to_string())?;
        let _ = window.set_title(&title);
        let _ = window.set_focus();
        crate::input::set_session_focused(true);
        return Ok(());
    }

    let builder = WebviewWindowBuilder::new(app, SESSION_LABEL, WebviewUrl::External(url))
        .title(title)
        .inner_size(1280.0, 800.0)
        .maximized(true)
        .center()
        .devtools(cfg!(debug_assertions))
        .initialization_script(include_str!("inject.js"))
        .on_page_load(|_window, payload| {
            eprintln!("[session] {:?} {}", payload.event(), payload.url());
        });

    builder
        .build()
        .map_err(|_| "i18n:open_failed".to_string())?;
    crate::input::set_session_focused(true);

    Ok(())
}

pub fn close_session(app: &AppHandle) {
    if let Some(state) = app.try_state::<Mutex<SessionState>>() {
        if let Ok(mut session) = state.lock() {
            session.capture.disable();
        }
    }
    if let Some(window) = app.get_webview_window(SESSION_LABEL) {
        let _ = window.close();
    }
}

pub fn set_fullscreen(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let window = app
        .get_webview_window(SESSION_LABEL)
        .ok_or_else(|| "i18n:no_session".to_string())?;
    window
        .set_fullscreen(enabled)
        .map_err(|_| "i18n:fullscreen_failed".to_string())
}

pub fn set_capture(app: &AppHandle, enabled: bool) -> Result<bool, String> {
    let state = app.state::<Mutex<SessionState>>();
    let mut session = state
        .lock()
        .map_err(|_| "i18n:session_busy".to_string())?;

    if enabled {
        if app.get_webview_window(SESSION_LABEL).is_none() {
            return Err("i18n:no_session".into());
        }
        session.capture.enable(app)?;
    } else {
        session.capture.disable();
    }
    Ok(session.capture.is_enabled())
}
