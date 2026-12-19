mod input;
mod lan;
mod session;
mod shortcut;

use std::sync::Mutex;

#[cfg(debug_assertions)]
use std::net::TcpStream;
#[cfg(debug_assertions)]
use std::time::Duration;

use tauri::{Manager, WindowEvent};

use crate::session::{SessionState, SESSION_LABEL};

#[tauri::command]
fn normalize_target(address: String) -> Result<String, String> {
    lan::normalize_lan_url(&address).map(|url| url.to_string())
}

#[tauri::command]
async fn open_session(app: tauri::AppHandle, address: String) -> Result<String, String> {
    let url = lan::normalize_lan_url(&address)?;
    let href = url.to_string();
    session::open_session(&app, url)?;
    crate::input::set_session_focused(true);
    Ok(href)
}

#[tauri::command]
fn close_session(app: tauri::AppHandle) {
    session::close_session(&app);
}

#[tauri::command]
fn set_session_fullscreen(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    session::set_fullscreen(&app, enabled)
}

#[tauri::command]
fn set_input_capture(app: tauri::AppHandle, enabled: bool) -> Result<bool, String> {
    session::set_capture(&app, enabled)
}

#[tauri::command]
fn release_chord() -> &'static str {
    input::RELEASE_HINT
}

#[tauri::command]
fn set_capture_shortcut(app: tauri::AppHandle, shortcut: String) -> Result<String, String> {
    shortcut::set_accelerator(&app, &shortcut)
}

#[tauri::command]
fn pause_capture_shortcut(app: tauri::AppHandle) {
    shortcut::pause(&app);
}

#[tauri::command]
fn resume_capture_shortcut(app: tauri::AppHandle) -> Result<(), String> {
    shortcut::resume(&app)
}

const REPO_URL: &str = "https://github.com/niuhf0452/tailremote-desktop";

#[tauri::command]
fn open_repo() -> Result<(), String> {
    open_url(REPO_URL)
}

fn open_url(url: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut command = std::process::Command::new("open");
        command.arg(url);
        command
    };
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut command = std::process::Command::new("cmd");
        command.args(["/C", "start", "", url]);
        command
    };
    #[cfg(target_os = "linux")]
    let mut command = {
        let mut command = std::process::Command::new("xdg-open");
        command.arg(url);
        command
    };
    let status = command
        .status()
        .map_err(|_| "i18n:open_repo_failed".to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("i18n:open_repo_failed".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(Mutex::new(SessionState::default()))
        .setup(|app| {
            shortcut::register_default(app.handle())
                .map_err(|err| -> Box<dyn std::error::Error> { err.into() })?;
            #[cfg(debug_assertions)]
            warn_if_dev_frontend_down(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            normalize_target,
            open_session,
            close_session,
            set_session_fullscreen,
            set_input_capture,
            release_chord,
            set_capture_shortcut,
            pause_capture_shortcut,
            resume_capture_shortcut,
            open_repo,
        ])
        .on_window_event(|window, event| {
            if window.label() != SESSION_LABEL {
                return;
            }
            match event {
                WindowEvent::Focused(focused) => {
                    input::set_session_focused(*focused);
                }
                WindowEvent::Destroyed => {
                    input::set_session_focused(false);
                    if let Some(state) = window.app_handle().try_state::<Mutex<SessionState>>() {
                        if let Ok(mut session) = state.lock() {
                            session.capture.disable();
                        }
                    }
                    use tauri::Emitter;
                    let _ = window.app_handle().emit("capture-changed", false);
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running TailRemote Desktop");
}

/// Debug builds load the Vite URL. Opening the fake .app from Finder (for
/// Accessibility) leaves a white window because nothing is serving :1420.
#[cfg(debug_assertions)]
fn warn_if_dev_frontend_down(app: &tauri::AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        for _ in 0..8 {
            if TcpStream::connect_timeout(
                &"127.0.0.1:1420".parse().unwrap(),
                Duration::from_millis(200),
            )
            .is_ok()
            {
                return;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        eprintln!(
            "[main] Vite is not running on http://localhost:1420 — \
             start with `npm run tauri dev`, do not open tailremote-desktop.app from Finder"
        );
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.eval(
                r##"document.documentElement.innerHTML = `
<style>
  html,body{margin:0;height:100%;font-family:-apple-system,sans-serif;background:#111;color:#f4f4f5}
  main{padding:32px;max-width:36em;line-height:1.5}
  code{background:#222;padding:.1em .35em;border-radius:4px}
</style>
<main>
  <h1>开发前端没有启动</h1>
  <p>不要从 Finder 打开 <code>target/debug/tailremote-desktop.app</code>。那个包只给系统权限用，主窗口要连 Vite。</p>
  <p>在项目目录运行：</p>
  <p><code>npm run tauri dev</code></p>
</main>`;"##,
            );
        }
    });
}
