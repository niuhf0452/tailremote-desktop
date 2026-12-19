//! macOS: CGEvent tap (HID) + TIS input-source lock.
//!
//! Accessibility permission is required to consume IME chords (Ctrl+Space,
//! CapsLock, 英数/かな) before Text Input Sources. While captured and the
//! session is focused, switch to a Latin source (ABC) so local composition
//! never starts; physical keys are injected into the host viewer.

use std::ffi::c_void;
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicPtr, Ordering};
use std::sync::mpsc;
use std::sync::Mutex;
use std::time::Duration;

use core_foundation::array::{CFArray, CFArrayGetValueAtIndex};
use core_foundation::base::{CFType, CFTypeRef, TCFType};
use core_foundation::boolean::CFBoolean;
use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
use core_foundation::runloop::{kCFRunLoopCommonModes, CFRunLoop, CFRunLoopSource};
use core_foundation::string::{CFString, CFStringRef};
use core_graphics::event::{
    CallbackResult, CGEvent, CGEventFlags, CGEventTap, CGEventTapLocation, CGEventTapOptions,
    CGEventTapPlacement, CGEventType, EventField, KeyCode,
};
use tauri::{AppHandle, Manager};

use super::{MOD_ALT, MOD_CAPS, MOD_CTRL, MOD_META, MOD_SHIFT};
use crate::session::SESSION_LABEL;

type TisInputSourceRef = CFTypeRef;

#[link(name = "Carbon", kind = "framework")]
unsafe extern "C" {
    static kTISPropertyInputSourceID: CFStringRef;
    fn TISCopyCurrentKeyboardInputSource() -> TisInputSourceRef;
    fn TISCopyInputSourceForLanguage(language: CFStringRef) -> TisInputSourceRef;
    fn TISCreateInputSourceList(
        properties: CFDictionaryRef,
        include_all_installed: u8,
    ) -> core_foundation::array::CFArrayRef;
    fn TISSelectInputSource(source: TisInputSourceRef) -> i32;
}

#[link(name = "ApplicationServices", kind = "framework")]
unsafe extern "C" {
    static kAXTrustedCheckOptionPrompt: CFStringRef;
    fn AXIsProcessTrusted() -> u8;
    fn AXIsProcessTrustedWithOptions(options: CFDictionaryRef) -> u8;
}

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    fn CGEventTapEnable(tap: core_foundation::mach_port::CFMachPortRef, enable: bool);
}

unsafe extern "C" {
    fn pthread_main_np() -> i32;
}

const FN: u16 = 0x3F;
const AX_ERROR: &str = "i18n:ax_permission";

static SESSION_FOCUSED: AtomicBool = AtomicBool::new(false);
static AX_PROMPTED: AtomicBool = AtomicBool::new(false);
static EAT_SPACE_UP: AtomicBool = AtomicBool::new(false);
static TAP_PORT: AtomicPtr<c_void> = AtomicPtr::new(ptr::null_mut());
static APP: Mutex<Option<AppHandle>> = Mutex::new(None);
static CAPTURE: Mutex<Option<MacCapture>> = Mutex::new(None);

struct MacCapture {
    _tap: CGEventTap<'static>,
    source: CFRunLoopSource,
    previous_ime: Option<CFType>,
    latin: Option<CFType>,
}

unsafe impl Send for MacCapture {}

impl Drop for MacCapture {
    fn drop(&mut self) {
        TAP_PORT.store(ptr::null_mut(), Ordering::Relaxed);
        unsafe {
            CFRunLoop::get_current().remove_source(&self.source, kCFRunLoopCommonModes);
        }
        if let Some(prev) = self.previous_ime.take() {
            select_source(&prev);
        }
    }
}

pub fn enable(app: &AppHandle) -> Result<(), String> {
    let handle = app.clone();
    if let Ok(mut guard) = APP.lock() {
        *guard = Some(handle.clone());
    }
    on_main(app, move || enable_on_main(handle))?
}

pub fn disable() {
    if is_main_thread() {
        disable_on_main();
        return;
    }
    let app = APP.lock().ok().and_then(|guard| guard.clone());
    if let Some(app) = app {
        let (tx, rx) = mpsc::sync_channel(1);
        if app
            .run_on_main_thread(move || {
                disable_on_main();
                let _ = tx.send(());
            })
            .is_ok()
        {
            let _ = rx.recv_timeout(Duration::from_secs(2));
        }
    }
}

pub fn set_session_focused(focused: bool) {
    SESSION_FOCUSED.store(focused, Ordering::Relaxed);
    if !is_main_thread() {
        return;
    }
    apply_ime_for_focus(focused);
}

fn enable_on_main(app: AppHandle) -> Result<(), String> {
    if CAPTURE.lock().map(|g| g.is_some()).unwrap_or(false) {
        apply_ime_for_focus(SESSION_FOCUSED.load(Ordering::Relaxed));
        return Ok(());
    }

    if !accessibility_trusted() {
        prompt_accessibility_once();
        if !accessibility_trusted() {
            open_accessibility_settings();
            return Err(AX_ERROR.into());
        }
    }

    let latin = latin_source();
    if latin.is_none() {
        eprintln!("[capture] no Latin input source (ABC/US); IME chords still intercepted");
    }
    let previous_ime = current_ime();
    if SESSION_FOCUSED.load(Ordering::Relaxed) {
        if let Some(ref latin) = latin {
            select_source(latin);
        }
    }

    let tap = CGEventTap::new(
        CGEventTapLocation::HID,
        CGEventTapPlacement::HeadInsertEventTap,
        CGEventTapOptions::Default,
        vec![
            CGEventType::KeyDown,
            CGEventType::KeyUp,
            CGEventType::FlagsChanged,
        ],
        move |_proxy, etype, event| handle_event(&app, etype, event),
    )
    .map_err(|()| AX_ERROR.to_string())?;

    let source = tap
        .mach_port()
        .create_runloop_source(0)
        .map_err(|()| "Could not attach keyboard tap to the run loop".to_string())?;
    unsafe {
        CFRunLoop::get_current().add_source(&source, kCFRunLoopCommonModes);
    }
    TAP_PORT.store(
        tap.mach_port().as_concrete_TypeRef() as *mut c_void,
        Ordering::Relaxed,
    );
    tap.enable();

    let mut guard = CAPTURE
        .lock()
        .map_err(|_| "Keyboard capture state is busy".to_string())?;
    *guard = Some(MacCapture {
        _tap: tap,
        source,
        previous_ime,
        latin,
    });
    Ok(())
}

fn disable_on_main() {
    EAT_SPACE_UP.store(false, Ordering::Relaxed);
    if let Ok(mut guard) = CAPTURE.lock() {
        let _dropped = guard.take();
        drop(guard);
        drop(_dropped);
    }
}

fn apply_ime_for_focus(focused: bool) {
    let Ok(guard) = CAPTURE.lock() else {
        return;
    };
    let Some(state) = guard.as_ref() else {
        return;
    };
    if focused {
        if let Some(latin) = &state.latin {
            select_source(latin);
        }
    } else if let Some(prev) = &state.previous_ime {
        select_source(prev);
    }
}

fn handle_event(app: &AppHandle, etype: CGEventType, event: &CGEvent) -> CallbackResult {
    if matches!(
        etype,
        CGEventType::TapDisabledByTimeout | CGEventType::TapDisabledByUserInput
    ) {
        let port = TAP_PORT.load(Ordering::Relaxed);
        if !port.is_null() {
            unsafe {
                CGEventTapEnable(port as _, true);
            }
        }
        return CallbackResult::Keep;
    }

    if !SESSION_FOCUSED.load(Ordering::Relaxed) {
        return CallbackResult::Keep;
    }

    let keycode = event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE) as u16;
    let flags = event.get_flags();
    let repeat = event.get_integer_value_field(EventField::KEYBOARD_EVENT_AUTOREPEAT) != 0;

    if crate::shortcut::matches_macos(keycode, flags.bits()) {
        if matches!(etype, CGEventType::KeyDown) && !repeat {
            crate::shortcut::request_toggle(app);
        }
        return CallbackResult::Drop;
    }

    if keycode == FN {
        return CallbackResult::Drop;
    }

    if keycode == KeyCode::SPACE {
        let ctrl = flags.contains(CGEventFlags::CGEventFlagControl);
        let cmd = flags.contains(CGEventFlags::CGEventFlagCommand);
        match etype {
            CGEventType::KeyDown if ctrl && !cmd => {
                EAT_SPACE_UP.store(true, Ordering::Relaxed);
                inject(app, "down", "Space", modifier_bits(flags), repeat);
                return CallbackResult::Drop;
            }
            CGEventType::KeyUp if EAT_SPACE_UP.swap(false, Ordering::Relaxed) => {
                inject(app, "up", "Space", modifier_bits(flags) | MOD_CTRL, false);
                return CallbackResult::Drop;
            }
            _ => {}
        }
    }

    if keycode == KeyCode::CAPS_LOCK {
        match etype {
            CGEventType::KeyDown => {
                inject(app, "down", "CapsLock", modifier_bits(flags), repeat);
                return CallbackResult::Drop;
            }
            CGEventType::KeyUp => {
                inject(app, "up", "CapsLock", modifier_bits(flags), false);
                return CallbackResult::Drop;
            }
            CGEventType::FlagsChanged => {
                inject(app, "down", "CapsLock", modifier_bits(flags), false);
                inject(app, "up", "CapsLock", modifier_bits(flags), false);
                return CallbackResult::Drop;
            }
            _ => {}
        }
    }

    if keycode == KeyCode::JIS_EISU || keycode == KeyCode::JIS_KANA {
        let code = if keycode == KeyCode::JIS_EISU {
            "Lang2"
        } else {
            "Lang1"
        };
        match etype {
            CGEventType::KeyDown => {
                inject(app, "down", code, modifier_bits(flags), repeat);
                return CallbackResult::Drop;
            }
            CGEventType::KeyUp => {
                inject(app, "up", code, modifier_bits(flags), false);
                return CallbackResult::Drop;
            }
            _ => {}
        }
    }

    CallbackResult::Keep
}

fn inject(app: &AppHandle, action: &str, code: &str, modifiers: u8, repeat: bool) {
    let Some(window) = app.get_webview_window(SESSION_LABEL) else {
        return;
    };
    let js = format!(
        "window.__trDesktop&&window.__trDesktop.injectKey({action:?},{code:?},{modifiers},{repeat})"
    );
    if let Err(err) = window.eval(js) {
        eprintln!("[capture] inject {code}: {err}");
    }
}

fn modifier_bits(flags: CGEventFlags) -> u8 {
    let mut bits = 0;
    if flags.contains(CGEventFlags::CGEventFlagShift) {
        bits |= MOD_SHIFT;
    }
    if flags.contains(CGEventFlags::CGEventFlagControl) {
        bits |= MOD_CTRL;
    }
    if flags.contains(CGEventFlags::CGEventFlagAlternate) {
        bits |= MOD_ALT;
    }
    if flags.contains(CGEventFlags::CGEventFlagCommand) {
        bits |= MOD_META;
    }
    if flags.contains(CGEventFlags::CGEventFlagAlphaShift) {
        bits |= MOD_CAPS;
    }
    bits
}

fn accessibility_trusted() -> bool {
    unsafe { AXIsProcessTrusted() != 0 }
}

fn prompt_accessibility_once() {
    if AX_PROMPTED.swap(true, Ordering::Relaxed) {
        return;
    }
    let key = unsafe { CFString::wrap_under_get_rule(kAXTrustedCheckOptionPrompt) };
    let dict = CFDictionary::from_CFType_pairs(&[(key, CFBoolean::true_value())]);
    let _ = unsafe { AXIsProcessTrustedWithOptions(dict.as_concrete_TypeRef()) };
}

fn open_accessibility_settings() {
    let _ = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
        .spawn();
}

fn current_ime() -> Option<CFType> {
    let ptr = unsafe { TISCopyCurrentKeyboardInputSource() };
    wrap_retained(ptr)
}

fn latin_source() -> Option<CFType> {
    let lang = CFString::from_static_string("en");
    let from_lang = unsafe { TISCopyInputSourceForLanguage(lang.as_concrete_TypeRef()) };
    if let Some(source) = wrap_retained(from_lang) {
        return Some(source);
    }
    for id in ["com.apple.keylayout.ABC", "com.apple.keylayout.US"] {
        if let Some(source) = find_source(id, false).or_else(|| find_source(id, true)) {
            return Some(source);
        }
    }
    None
}

fn find_source(id: &str, all_installed: bool) -> Option<CFType> {
    let key = unsafe { CFString::wrap_under_get_rule(kTISPropertyInputSourceID) };
    let value = CFString::new(id);
    let filter = CFDictionary::from_CFType_pairs(&[(key, value)]);
    let list = unsafe { TISCreateInputSourceList(filter.as_concrete_TypeRef(), u8::from(all_installed)) };
    if list.is_null() {
        return None;
    }
    let array: CFArray = unsafe { CFArray::wrap_under_create_rule(list) };
    if array.is_empty() {
        return None;
    }
    let raw = unsafe { CFArrayGetValueAtIndex(array.as_concrete_TypeRef(), 0) };
    if raw.is_null() {
        None
    } else {
        Some(unsafe { CFType::wrap_under_get_rule(raw as CFTypeRef) })
    }
}

fn wrap_retained(ptr: TisInputSourceRef) -> Option<CFType> {
    if ptr.is_null() {
        None
    } else {
        Some(unsafe { CFType::wrap_under_create_rule(ptr) })
    }
}

fn select_source(source: &CFType) {
    unsafe {
        let _ = TISSelectInputSource(source.as_concrete_TypeRef());
    }
}

fn is_main_thread() -> bool {
    unsafe { pthread_main_np() != 0 }
}

fn on_main<T: Send + 'static>(
    app: &AppHandle,
    f: impl FnOnce() -> T + Send + 'static,
) -> Result<T, String> {
    if is_main_thread() {
        return Ok(f());
    }
    let (tx, rx) = mpsc::sync_channel(1);
    app.run_on_main_thread(move || {
        let _ = tx.send(f());
    })
    .map_err(|err| err.to_string())?;
    rx.recv_timeout(Duration::from_secs(5))
        .map_err(|_| "Timed out installing keyboard capture on the main thread".into())
}
