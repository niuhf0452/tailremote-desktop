//! Windows: low-level keyboard hook + IME association.
//!
//! WH_KEYBOARD_LL sees keys before WebView2 and before the local IME.
//! ImmAssociateContext(hwnd, null) / ITfThreadMgr::SetFocus(null) stops
//! local composition so Hangul/中文/日本語 toggles go to the host.

pub fn enable(_app: &tauri::AppHandle) -> Result<(), String> {
    // TODO: SetWindowsHookExW(WH_KEYBOARD_LL, ...)
    // TODO: map VK_* / scan codes to KeyboardEvent.code
    // TODO: ImmAssociateContext(session_hwnd, null) while captured
    Err("Windows keyboard capture is not implemented yet".into())
}

pub fn disable() {}

pub fn set_session_focused(_focused: bool) {}
