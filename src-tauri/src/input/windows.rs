//! Windows: low-level keyboard hook + IME detach.
//!
//! WH_KEYBOARD_LL sees keys before WebView2 and before the local IME.
//! Returning a non-zero value eats the event so Ctrl+Space / CapsLock /
//! Ctrl+W never reach the OS. ImmAssociateContextEx(..., IACE_CHILDREN)
//! stops composition on the session HWND tree.

use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, AtomicU8, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Threading::GetCurrentThreadId;
use windows_sys::Win32::UI::Input::Ime::{ImmAssociateContextEx, IACE_CHILDREN};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetMessageW, PostThreadMessageW, SetWindowsHookExW, TranslateMessage,
    UnhookWindowsHookEx, HHOOK, KBDLLHOOKSTRUCT, MSG, WH_KEYBOARD_LL, WM_KEYDOWN, WM_KEYUP,
    WM_QUIT, WM_SYSKEYDOWN, WM_SYSKEYUP,
};

use super::{handle_captured_key, KeyEvent, MOD_ALT, MOD_CTRL, MOD_META, MOD_SHIFT};
use crate::session::SESSION_LABEL;

const LLKHF_EXTENDED: u32 = 0x01;
const LLKHF_INJECTED: u32 = 0x10;

const VK_BACK: u32 = 0x08;
const VK_TAB: u32 = 0x09;
const VK_RETURN: u32 = 0x0D;
const VK_SHIFT: u32 = 0x10;
const VK_CONTROL: u32 = 0x11;
const VK_MENU: u32 = 0x12;
const VK_CAPITAL: u32 = 0x14;
const VK_HANGUL: u32 = 0x15;
const VK_JUNJA: u32 = 0x17;
const VK_HANJA: u32 = 0x19;
const VK_ESCAPE: u32 = 0x1B;
const VK_SPACE: u32 = 0x20;
const VK_LWIN: u32 = 0x5B;
const VK_RWIN: u32 = 0x5C;
const VK_LSHIFT: u32 = 0xA0;
const VK_RSHIFT: u32 = 0xA1;
const VK_LCONTROL: u32 = 0xA2;
const VK_RCONTROL: u32 = 0xA3;
const VK_LMENU: u32 = 0xA4;
const VK_RMENU: u32 = 0xA5;

static SESSION_FOCUSED: AtomicBool = AtomicBool::new(false);
static HOOK: AtomicUsize = AtomicUsize::new(0);
static THREAD_ID: AtomicU32 = AtomicU32::new(0);
static SESSION_HWND: AtomicIsize = AtomicIsize::new(0);
static MODS: AtomicU8 = AtomicU8::new(0);
static APP: Mutex<Option<AppHandle>> = Mutex::new(None);

pub fn enable(app: &AppHandle) -> Result<(), String> {
    if let Ok(mut guard) = APP.lock() {
        *guard = Some(app.clone());
    }
    detach_ime(app);
    install_hook()
}

pub fn disable() {
    SESSION_HWND.store(0, Ordering::Relaxed);
    let tid = THREAD_ID.swap(0, Ordering::Relaxed);
    if tid != 0 {
        unsafe {
            let _ = PostThreadMessageW(tid, WM_QUIT, 0, 0);
        }
        for _ in 0..50 {
            if HOOK.load(Ordering::Relaxed) == 0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

pub fn set_session_focused(focused: bool) {
    SESSION_FOCUSED.store(focused, Ordering::Relaxed);
    if focused {
        if let Ok(guard) = APP.lock() {
            if let Some(app) = guard.as_ref() {
                detach_ime(app);
            }
        }
    }
}

fn detach_ime(app: &AppHandle) {
    let Some(window) = app.get_webview_window(SESSION_LABEL) else {
        return;
    };
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let raw = hwnd.0 as isize;
    SESSION_HWND.store(raw, Ordering::Relaxed);
    unsafe {
        let _ = ImmAssociateContextEx(raw as HWND, std::ptr::null_mut(), IACE_CHILDREN);
    }
}

fn install_hook() -> Result<(), String> {
    if HOOK.load(Ordering::Relaxed) != 0 {
        return Ok(());
    }
    let (tx, rx) = std::sync::mpsc::sync_channel(1);
    std::thread::Builder::new()
        .name("tr-kbd-hook".into())
        .spawn(move || unsafe {
            let module = GetModuleHandleW(std::ptr::null());
            let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(low_level_proc), module, 0);
            if hook.is_null() {
                let _ = tx.send(Err("i18n:capture_windows".to_string()));
                return;
            }
            HOOK.store(hook as usize, Ordering::Relaxed);
            THREAD_ID.store(GetCurrentThreadId(), Ordering::Relaxed);
            let _ = tx.send(Ok(()));
            let mut msg = std::mem::zeroed::<MSG>();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
            }
            UnhookWindowsHookEx(hook);
            HOOK.store(0, Ordering::Relaxed);
            THREAD_ID.store(0, Ordering::Relaxed);
        })
        .map_err(|_| "i18n:capture_windows".to_string())?;
    rx.recv().unwrap_or(Err("i18n:capture_windows".into()))
}

unsafe extern "system" fn low_level_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let hook = HOOK.load(Ordering::Relaxed) as HHOOK;
    if code < 0 {
        return unsafe { CallNextHookEx(hook, code, wparam, lparam) };
    }
    let info = unsafe { &*(lparam as *const KBDLLHOOKSTRUCT) };
    if info.flags & LLKHF_INJECTED != 0 {
        return unsafe { CallNextHookEx(hook, code, wparam, lparam) };
    }

    let down = matches!(wparam as u32, WM_KEYDOWN | WM_SYSKEYDOWN);
    let up = matches!(wparam as u32, WM_KEYUP | WM_SYSKEYUP);
    if down || up {
        update_mods(info.vkCode, down);
    }

    if !SESSION_FOCUSED.load(Ordering::Relaxed) {
        return unsafe { CallNextHookEx(hook, code, wparam, lparam) };
    }

    let Some(code_name) = vk_to_code(info.vkCode, info.flags & LLKHF_EXTENDED != 0) else {
        return unsafe { CallNextHookEx(hook, code, wparam, lparam) };
    };

    let event = KeyEvent {
        down,
        code: code_name.into(),
        modifiers: MODS.load(Ordering::Relaxed),
        repeat: false,
    };

    let app = APP.lock().ok().and_then(|guard| guard.clone());
    if let Some(app) = app {
        if handle_captured_key(&app, &event) {
            return 1;
        }
    }

    unsafe { CallNextHookEx(hook, code, wparam, lparam) }
}

fn update_mods(vk: u32, down: bool) {
    let bit = match vk {
        VK_SHIFT | VK_LSHIFT | VK_RSHIFT => MOD_SHIFT,
        VK_CONTROL | VK_LCONTROL | VK_RCONTROL => MOD_CTRL,
        VK_MENU | VK_LMENU | VK_RMENU => MOD_ALT,
        VK_LWIN | VK_RWIN => MOD_META,
        _ => return,
    };
    if down {
        MODS.fetch_or(bit, Ordering::Relaxed);
    } else {
        MODS.fetch_and(!bit, Ordering::Relaxed);
    }
}

fn vk_to_code(vk: u32, extended: bool) -> Option<&'static str> {
    Some(match vk {
        VK_BACK => "Backspace",
        VK_TAB => "Tab",
        VK_RETURN if extended => "NumpadEnter",
        VK_RETURN => "Enter",
        VK_CAPITAL => "CapsLock",
        VK_HANGUL | VK_JUNJA => "Lang1",
        VK_HANJA => "Lang2",
        VK_ESCAPE => "Escape",
        VK_SPACE => "Space",
        0x30 => "Digit0",
        0x31 => "Digit1",
        0x32 => "Digit2",
        0x33 => "Digit3",
        0x34 => "Digit4",
        0x35 => "Digit5",
        0x36 => "Digit6",
        0x37 => "Digit7",
        0x38 => "Digit8",
        0x39 => "Digit9",
        0x41 => "KeyA",
        0x42 => "KeyB",
        0x43 => "KeyC",
        0x44 => "KeyD",
        0x45 => "KeyE",
        0x46 => "KeyF",
        0x47 => "KeyG",
        0x48 => "KeyH",
        0x49 => "KeyI",
        0x4A => "KeyJ",
        0x4B => "KeyK",
        0x4C => "KeyL",
        0x4D => "KeyM",
        0x4E => "KeyN",
        0x4F => "KeyO",
        0x50 => "KeyP",
        0x51 => "KeyQ",
        0x52 => "KeyR",
        0x53 => "KeyS",
        0x54 => "KeyT",
        0x55 => "KeyU",
        0x56 => "KeyV",
        0x57 => "KeyW",
        0x58 => "KeyX",
        0x59 => "KeyY",
        0x5A => "KeyZ",
        0x70 => "F1",
        0x71 => "F2",
        0x72 => "F3",
        0x73 => "F4",
        0x74 => "F5",
        0x75 => "F6",
        0x76 => "F7",
        0x77 => "F8",
        0x78 => "F9",
        0x79 => "F10",
        0x7A => "F11",
        0x7B => "F12",
        _ => return None,
    })
}
