//! Linux: X11 key grabs plus a GTK event filter.
//!
//! X11: `XGrabKey` on the root window for IME and browser chords so they
//! never reach ibus/fcitx or the compositor.
//! Wayland: grab what GTK can see on the session window (WebKit Ctrl+W /
//! Escape). Compositor chords such as Super+Tab may still be handled by
//! the compositor.

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::Mutex;
use std::time::Duration;

use gtk::gdk;
use gtk::glib;
use gtk::glib::translate::ToGlibPtr;
use gtk::prelude::*;
use tauri::{AppHandle, Manager};

use super::{handle_captured_key, KeyEvent, MOD_ALT, MOD_CTRL, MOD_META, MOD_SHIFT};
use crate::session::SESSION_LABEL;

static SESSION_FOCUSED: AtomicBool = AtomicBool::new(false);
static ENABLED: AtomicBool = AtomicBool::new(false);
static APP: Mutex<Option<AppHandle>> = Mutex::new(None);
static X11: Mutex<Option<Sender<X11Cmd>>> = Mutex::new(None);
static HOOKED_WIN: AtomicUsize = AtomicUsize::new(0);
static HOOKED_WIDGETS: Mutex<Vec<usize>> = Mutex::new(Vec::new());

enum X11Cmd {
    Grab,
    Ungrab,
    Quit,
}

pub fn enable(app: &AppHandle) -> Result<(), String> {
    ENABLED.store(true, Ordering::Relaxed);
    if let Ok(mut guard) = APP.lock() {
        *guard = Some(app.clone());
    }
    hook_gtk_on_main(app)?;
    start_x11()?;
    set_x11_grab(SESSION_FOCUSED.load(Ordering::Relaxed));
    Ok(())
}

pub fn disable() {
    ENABLED.store(false, Ordering::Relaxed);
    set_x11_grab(false);
    if let Ok(mut guard) = X11.lock() {
        if let Some(tx) = guard.take() {
            let _ = tx.send(X11Cmd::Quit);
        }
    }
}

pub fn set_session_focused(focused: bool) {
    SESSION_FOCUSED.store(focused, Ordering::Relaxed);
    set_x11_grab(focused && ENABLED.load(Ordering::Relaxed));
}

fn set_x11_grab(grab: bool) {
    if let Ok(guard) = X11.lock() {
        if let Some(tx) = guard.as_ref() {
            let _ = tx.send(if grab { X11Cmd::Grab } else { X11Cmd::Ungrab });
        }
    }
}

fn is_main_thread() -> bool {
    glib::MainContext::default().is_owner()
}

fn hook_gtk_on_main(app: &AppHandle) -> Result<(), String> {
    if is_main_thread() {
        return hook_gtk(app);
    }
    let handle = app.clone();
    let (tx, rx) = mpsc::sync_channel(1);
    app.run_on_main_thread(move || {
        let _ = tx.send(hook_gtk(&handle));
    })
    .map_err(|_| "i18n:capture_linux".to_string())?;
    rx.recv_timeout(Duration::from_secs(5))
        .map_err(|_| "i18n:capture_linux".to_string())?
}

fn hook_gtk(app: &AppHandle) -> Result<(), String> {
    let Some(window) = app.get_webview_window(SESSION_LABEL) else {
        return Err("i18n:no_session".into());
    };
    let gtk_win = window
        .gtk_window()
        .map_err(|_| "i18n:capture_linux".to_string())?;
    let win_ptr = gtk_win.to_glib_none().0 as usize;
    if HOOKED_WIN.swap(win_ptr, Ordering::Relaxed) != win_ptr {
        if let Ok(mut hooked) = HOOKED_WIDGETS.lock() {
            hooked.clear();
        }
    }
    hook_widget(gtk_win.upcast_ref());
    if let Ok(vbox) = window.default_vbox() {
        hook_widget(vbox.upcast_ref());
    }
    Ok(())
}

fn hook_widget(widget: &gtk::Widget) {
    let ptr = widget.to_glib_none().0 as usize;
    let first = if let Ok(mut hooked) = HOOKED_WIDGETS.lock() {
        if hooked.contains(&ptr) {
            false
        } else {
            hooked.push(ptr);
            true
        }
    } else {
        false
    };
    if first {
        widget.connect_key_press_event(|_, event| {
            if on_gtk_key(event, true) {
                glib::Propagation::Stop
            } else {
                glib::Propagation::Proceed
            }
        });
        widget.connect_key_release_event(|_, event| {
            if on_gtk_key(event, false) {
                glib::Propagation::Stop
            } else {
                glib::Propagation::Proceed
            }
        });
        if let Some(container) = widget.downcast_ref::<gtk::Container>() {
            container.connect_add(|_, child| {
                hook_widget(child);
            });
        }
    }
    if let Some(container) = widget.downcast_ref::<gtk::Container>() {
        for child in container.children() {
            hook_widget(&child);
        }
    }
}

fn on_gtk_key(event: &gdk::EventKey, down: bool) -> bool {
    if !ENABLED.load(Ordering::Relaxed) || !SESSION_FOCUSED.load(Ordering::Relaxed) {
        return false;
    }
    let Some(code) = gdk_to_code(event) else {
        return false;
    };
    let modifiers = gdk_mods(event.state());
    let app = APP.lock().ok().and_then(|guard| guard.clone());
    let Some(app) = app else {
        return false;
    };
    handle_captured_key(
        &app,
        &KeyEvent {
            down,
            code: code.into(),
            modifiers,
            repeat: false,
        },
    )
}

fn gdk_mods(state: gdk::ModifierType) -> u8 {
    let mut bits = 0;
    if state.contains(gdk::ModifierType::SHIFT_MASK) {
        bits |= MOD_SHIFT;
    }
    if state.contains(gdk::ModifierType::CONTROL_MASK) {
        bits |= MOD_CTRL;
    }
    if state.contains(gdk::ModifierType::MOD1_MASK) {
        bits |= MOD_ALT;
    }
    if state.contains(gdk::ModifierType::SUPER_MASK) || state.contains(gdk::ModifierType::META_MASK)
    {
        bits |= MOD_META;
    }
    bits
}

fn gdk_to_code(event: &gdk::EventKey) -> Option<&'static str> {
    use gdk::keys::constants as key;
    let val = event.keyval();
    if val == key::BackSpace {
        return Some("Backspace");
    }
    if val == key::Tab || val == key::ISO_Left_Tab {
        return Some("Tab");
    }
    if val == key::Return || val == key::KP_Enter {
        return Some("Enter");
    }
    if val == key::Escape {
        return Some("Escape");
    }
    if val == key::space {
        return Some("Space");
    }
    if val == key::Caps_Lock {
        return Some("CapsLock");
    }
    if val == key::Hangul {
        return Some("Lang1");
    }
    if val == key::Hangul_Hanja {
        return Some("Lang2");
    }
    if val == key::F1 {
        return Some("F1");
    }
    if val == key::F2 {
        return Some("F2");
    }
    if val == key::F3 {
        return Some("F3");
    }
    if val == key::F4 {
        return Some("F4");
    }
    if val == key::F5 {
        return Some("F5");
    }
    if val == key::F6 {
        return Some("F6");
    }
    if val == key::F7 {
        return Some("F7");
    }
    if val == key::F8 {
        return Some("F8");
    }
    if val == key::F9 {
        return Some("F9");
    }
    if val == key::F10 {
        return Some("F10");
    }
    if val == key::F11 {
        return Some("F11");
    }
    if val == key::F12 {
        return Some("F12");
    }
    let ch = val.to_unicode()?.to_ascii_lowercase();
    Some(match ch {
        'a' => "KeyA",
        'f' => "KeyF",
        'g' => "KeyG",
        'l' => "KeyL",
        'n' => "KeyN",
        'p' => "KeyP",
        'q' => "KeyQ",
        'r' => "KeyR",
        's' => "KeyS",
        't' => "KeyT",
        'w' => "KeyW",
        _ => return None,
    })
}

fn start_x11() -> Result<(), String> {
    if std::env::var_os("DISPLAY").is_none() {
        return Ok(());
    }
    if X11.lock().map(|g| g.is_some()).unwrap_or(true) {
        return Ok(());
    }
    let (tx, rx) = mpsc::channel();
    match std::thread::Builder::new()
        .name("tr-x11-grab".into())
        .spawn(move || x11_loop(rx))
    {
        Ok(_) => {
            if let Ok(mut guard) = X11.lock() {
                *guard = Some(tx);
            }
            Ok(())
        }
        Err(_) => Err("i18n:capture_linux".into()),
    }
}

struct GrabbedKeys {
    space: Option<u8>,
    caps: Option<u8>,
    escape: Option<u8>,
    tab: Option<u8>,
    f4: Option<u8>,
    f5: Option<u8>,
    f8: Option<u8>,
    f11: Option<u8>,
    w: Option<u8>,
    q: Option<u8>,
    r: Option<u8>,
    t: Option<u8>,
    n: Option<u8>,
    f: Option<u8>,
    l: Option<u8>,
    p: Option<u8>,
    s: Option<u8>,
    g: Option<u8>,
    backspace: Option<u8>,
    hangul: Option<u8>,
    hanja: Option<u8>,
}

fn x11_loop(rx: mpsc::Receiver<X11Cmd>) {
    use x11rb::connection::Connection as _;
    use x11rb::protocol::xproto::ConnectionExt;
    use x11rb::protocol::Event;

    let Ok((conn, screen_num)) = x11rb::connect(None) else {
        while let Ok(cmd) = rx.recv() {
            if matches!(cmd, X11Cmd::Quit) {
                break;
            }
        }
        return;
    };
    let screen = &conn.setup().roots[screen_num];
    let root = screen.root;
    let min_keycode = conn.setup().min_keycode;
    let count = conn.setup().max_keycode.saturating_sub(min_keycode).saturating_add(1);
    let Ok(cookie) = conn.get_keyboard_mapping(min_keycode, count) else {
        return;
    };
    let Ok(mapping) = cookie.reply() else {
        return;
    };

    let keys = GrabbedKeys {
        space: keycode_for(&mapping, min_keycode, 0x0020),
        caps: keycode_for(&mapping, min_keycode, 0xFFE5),
        escape: keycode_for(&mapping, min_keycode, 0xFF1B),
        tab: keycode_for(&mapping, min_keycode, 0xFF09),
        f4: keycode_for(&mapping, min_keycode, 0xFFC1),
        f5: keycode_for(&mapping, min_keycode, 0xFFC2),
        f8: keycode_for(&mapping, min_keycode, 0xFFC5),
        f11: keycode_for(&mapping, min_keycode, 0xFFC8),
        w: keycode_for(&mapping, min_keycode, u32::from(b'w')),
        q: keycode_for(&mapping, min_keycode, u32::from(b'q')),
        r: keycode_for(&mapping, min_keycode, u32::from(b'r')),
        t: keycode_for(&mapping, min_keycode, u32::from(b't')),
        n: keycode_for(&mapping, min_keycode, u32::from(b'n')),
        f: keycode_for(&mapping, min_keycode, u32::from(b'f')),
        l: keycode_for(&mapping, min_keycode, u32::from(b'l')),
        p: keycode_for(&mapping, min_keycode, u32::from(b'p')),
        s: keycode_for(&mapping, min_keycode, u32::from(b's')),
        g: keycode_for(&mapping, min_keycode, u32::from(b'g')),
        backspace: keycode_for(&mapping, min_keycode, 0xFF08),
        hangul: keycode_for(&mapping, min_keycode, 0xFF31),
        hanja: keycode_for(&mapping, min_keycode, 0xFF34),
    };

    let mut grabbed = false;
    loop {
        while let Ok(cmd) = rx.try_recv() {
            match cmd {
                X11Cmd::Quit => return,
                X11Cmd::Grab if !grabbed => {
                    grab_all(&conn, root, &keys);
                    grabbed = true;
                }
                X11Cmd::Ungrab if grabbed => {
                    ungrab_all(&conn, root);
                    grabbed = false;
                }
                _ => {}
            }
        }

        let event = match conn.poll_for_event() {
            Ok(Some(ev)) => ev,
            Ok(None) => {
                std::thread::sleep(Duration::from_millis(8));
                continue;
            }
            Err(_) => break,
        };

        if !grabbed || !ENABLED.load(Ordering::Relaxed) || !SESSION_FOCUSED.load(Ordering::Relaxed) {
            continue;
        }

        let (down, detail, state) = match event {
            Event::KeyPress(e) => (true, e.detail, e.state),
            Event::KeyRelease(e) => (false, e.detail, e.state),
            _ => continue,
        };
        let modifiers = x_mods(u16::from(state));
        let Some(code) = x_code(detail, &keys) else {
            continue;
        };
        let app = APP.lock().ok().and_then(|guard| guard.clone());
        if let Some(app) = app {
            let _ = handle_captured_key(
                &app,
                &KeyEvent {
                    down,
                    code: code.into(),
                    modifiers,
                    repeat: false,
                },
            );
        }
    }
}

fn keycode_for(
    mapping: &x11rb::protocol::xproto::GetKeyboardMappingReply,
    min_keycode: u8,
    keysym: u32,
) -> Option<u8> {
    let width = mapping.keysyms_per_keycode as usize;
    if width == 0 {
        return None;
    }
    mapping
        .keysyms
        .chunks(width)
        .enumerate()
        .find(|(_, syms)| syms.contains(&keysym))
        .map(|(i, _)| min_keycode.saturating_add(i as u8))
}

fn x_mods(state: u16) -> u8 {
    const SHIFT: u16 = 1;
    const CONTROL: u16 = 4;
    const MOD1: u16 = 8;
    const MOD4: u16 = 64;
    let mut bits = 0;
    if state & SHIFT != 0 {
        bits |= MOD_SHIFT;
    }
    if state & CONTROL != 0 {
        bits |= MOD_CTRL;
    }
    if state & MOD1 != 0 {
        bits |= MOD_ALT;
    }
    if state & MOD4 != 0 {
        bits |= MOD_META;
    }
    bits
}

fn x_code(keycode: u8, keys: &GrabbedKeys) -> Option<&'static str> {
    if Some(keycode) == keys.space {
        return Some("Space");
    }
    if Some(keycode) == keys.caps {
        return Some("CapsLock");
    }
    if Some(keycode) == keys.escape {
        return Some("Escape");
    }
    if Some(keycode) == keys.tab {
        return Some("Tab");
    }
    if Some(keycode) == keys.f4 {
        return Some("F4");
    }
    if Some(keycode) == keys.f5 {
        return Some("F5");
    }
    if Some(keycode) == keys.f8 {
        return Some("F8");
    }
    if Some(keycode) == keys.f11 {
        return Some("F11");
    }
    if Some(keycode) == keys.w {
        return Some("KeyW");
    }
    if Some(keycode) == keys.q {
        return Some("KeyQ");
    }
    if Some(keycode) == keys.r {
        return Some("KeyR");
    }
    if Some(keycode) == keys.t {
        return Some("KeyT");
    }
    if Some(keycode) == keys.n {
        return Some("KeyN");
    }
    if Some(keycode) == keys.f {
        return Some("KeyF");
    }
    if Some(keycode) == keys.l {
        return Some("KeyL");
    }
    if Some(keycode) == keys.p {
        return Some("KeyP");
    }
    if Some(keycode) == keys.s {
        return Some("KeyS");
    }
    if Some(keycode) == keys.g {
        return Some("KeyG");
    }
    if Some(keycode) == keys.backspace {
        return Some("Backspace");
    }
    if Some(keycode) == keys.hangul {
        return Some("Lang1");
    }
    if Some(keycode) == keys.hanja {
        return Some("Lang2");
    }
    None
}

fn grab_all(
    conn: &impl x11rb::connection::Connection,
    root: u32,
    keys: &GrabbedKeys,
) {
    use x11rb::protocol::xproto::{ConnectionExt, GrabMode, ModMask};

    let none = ModMask::from(0u8);
    let control = ModMask::CONTROL;
    let alt = ModMask::M1;
    let shift = ModMask::SHIFT;
    let super_mod = ModMask::M4;

    let grab = |mods: ModMask, key: Option<u8>| {
        let Some(key) = key else {
            return;
        };
        if mods == ModMask::ANY {
            let _ = conn.grab_key(
                false,
                root,
                ModMask::ANY,
                key,
                GrabMode::ASYNC,
                GrabMode::ASYNC,
            );
            return;
        }
        for extra in [none, ModMask::LOCK, ModMask::M2, ModMask::LOCK | ModMask::M2] {
            let _ = conn.grab_key(
                false,
                root,
                mods | extra,
                key,
                GrabMode::ASYNC,
                GrabMode::ASYNC,
            );
        }
    };

    grab(control, keys.space);
    grab(control | shift, keys.space);
    grab(control | alt, keys.space);
    grab(super_mod, keys.space);
    grab(ModMask::ANY, keys.caps);
    grab(ModMask::ANY, keys.escape);
    grab(ModMask::ANY, keys.hangul);
    grab(ModMask::ANY, keys.hanja);
    grab(alt, keys.tab);
    grab(super_mod, keys.tab);
    grab(alt, keys.f4);
    grab(ModMask::ANY, keys.f5);
    grab(ModMask::ANY, keys.f11);
    grab(control | alt | shift, keys.f8);
    grab(control, keys.w);
    grab(control, keys.q);
    grab(control, keys.r);
    grab(control, keys.t);
    grab(control, keys.n);
    grab(control, keys.f);
    grab(control, keys.l);
    grab(control, keys.p);
    grab(control, keys.s);
    grab(control, keys.g);
    grab(control | alt, keys.backspace);
    let _ = conn.flush();
}

fn ungrab_all(conn: &impl x11rb::connection::Connection, root: u32) {
    use x11rb::protocol::xproto::{ConnectionExt, ModMask};
    let _ = conn.ungrab_key(0u8, root, ModMask::ANY);
    let _ = conn.flush();
}
