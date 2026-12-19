export type Chord = {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  code: string;
};

export const SHORTCUT_KEY = "tailremote.captureShortcut";

export const DEFAULT_CHORD: Chord = {
  ctrl: true,
  alt: true,
  shift: true,
  meta: false,
  code: "F8",
};

const MODIFIER_CODES = new Set([
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
]);

export function loadChord(): Chord {
  try {
    const raw = localStorage.getItem(SHORTCUT_KEY);
    if (!raw) return { ...DEFAULT_CHORD };
    const parsed = JSON.parse(raw) as Partial<Chord>;
    if (!parsed.code || typeof parsed.code !== "string") return { ...DEFAULT_CHORD };
    return {
      ctrl: Boolean(parsed.ctrl),
      alt: Boolean(parsed.alt),
      shift: Boolean(parsed.shift),
      meta: Boolean(parsed.meta),
      code: parsed.code,
    };
  } catch {
    return { ...DEFAULT_CHORD };
  }
}

export function saveChord(chord: Chord) {
  localStorage.setItem(SHORTCUT_KEY, JSON.stringify(chord));
}

export function chordFromEvent(event: KeyboardEvent): Chord | null {
  if (MODIFIER_CODES.has(event.code) || event.code === "Escape") return null;
  return {
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey,
    code: event.code,
  };
}

export function validateChord(chord: Chord): "shortcut_need_mod" | "shortcut_conflict" | null {
  if (!chord.ctrl && !chord.alt && !chord.meta) return "shortcut_need_mod";
  if (chord.code === "Backspace" && chord.ctrl && chord.alt && !chord.meta) {
    return "shortcut_conflict";
  }
  return null;
}

export function accelerator(chord: Chord): string {
  const parts: string[] = [];
  if (chord.ctrl) parts.push("Control");
  if (chord.alt) parts.push("Alt");
  if (chord.shift) parts.push("Shift");
  if (chord.meta) parts.push("Super");
  parts.push(chord.code);
  return parts.join("+");
}

function prettyCode(code: string): string {
  if (code.startsWith("Key") && code.length === 4) return code.slice(3);
  if (code.startsWith("Digit") && code.length === 6) return code.slice(5);
  if (code === "Backquote") return "`";
  if (code === "Minus") return "-";
  if (code === "Equal") return "=";
  if (code === "BracketLeft") return "[";
  if (code === "BracketRight") return "]";
  if (code === "Backslash") return "\\";
  if (code === "Semicolon") return ";";
  if (code === "Quote") return "'";
  if (code === "Comma") return ",";
  if (code === "Period") return ".";
  if (code === "Slash") return "/";
  if (code === "ArrowUp") return "↑";
  if (code === "ArrowDown") return "↓";
  if (code === "ArrowLeft") return "←";
  if (code === "ArrowRight") return "→";
  return code;
}

export function formatChord(chord: Chord): string {
  const parts: string[] = [];
  if (chord.ctrl) parts.push("Ctrl");
  if (chord.alt) parts.push("Alt");
  if (chord.shift) parts.push("Shift");
  if (chord.meta) parts.push(navigator.platform.toLowerCase().includes("mac") ? "Cmd" : "Win");
  parts.push(prettyCode(chord.code));
  return parts.join("+");
}
