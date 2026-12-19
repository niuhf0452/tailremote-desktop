(() => {
  if (window.__trDesktop) return;

  const modifierBits = {
    ShiftLeft: 1,
    ShiftRight: 1,
    ControlLeft: 2,
    ControlRight: 2,
    AltLeft: 4,
    AltRight: 4,
    MetaLeft: 8,
    MetaRight: 8,
  };

  function target() {
    return document.getElementById("stage") || document.body;
  }

  const keyForCode = {
    Space: " ",
    CapsLock: "CapsLock",
    Lang1: "Lang1",
    Lang2: "Lang2",
  };

  function dispatchKey(action, code, modifiers, repeat) {
    const down = action === "down";
    const type = down ? "keydown" : "keyup";
    const event = new KeyboardEvent(type, {
      code,
      key: keyForCode[code] || code,
      bubbles: true,
      cancelable: true,
      repeat: Boolean(repeat),
      shiftKey: Boolean(modifiers & 1),
      ctrlKey: Boolean(modifiers & 2),
      altKey: Boolean(modifiers & 4),
      metaKey: Boolean(modifiers & 8),
    });
    target().dispatchEvent(event);
  }

  window.__trDesktop = {
    injectKey: dispatchKey,
    modifierBits,
    releaseHint: "Ctrl+Alt+Backspace",
  };
})();
