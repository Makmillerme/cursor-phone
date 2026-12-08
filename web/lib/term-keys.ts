export type TermMods = {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  caps: boolean;
  num: boolean;
  scroll: boolean;
};

export const EMPTY_TERM_MODS: TermMods = {
  ctrl: false,
  alt: false,
  shift: false,
  caps: false,
  num: false,
  scroll: false,
};

export const TERM_KEY_SEQ = {
  esc: "\x1b",
  tab: "\t",
  enter: "\r",
  bksp: "\x7f",
  del: "\x1b[3~",
  left: "\x1b[D",
  right: "\x1b[C",
  up: "\x1b[A",
  down: "\x1b[B",
  home: "\x1b[H",
  end: "\x1b[F",
  pgup: "\x1b[5~",
  pgdn: "\x1b[6~",
  f1: "\x1bOP",
  f2: "\x1bOQ",
  f3: "\x1bOR",
  f4: "\x1bOS",
  f5: "\x1b[15~",
  f6: "\x1b[17~",
  f7: "\x1b[18~",
  f8: "\x1b[19~",
  f9: "\x1b[20~",
  f10: "\x1b[21~",
  f11: "\x1b[23~",
  f12: "\x1b[24~",
} as const;

export type TermKeyId = keyof typeof TERM_KEY_SEQ;

function controlChar(ch: string): string | null {
  if (ch.length !== 1) return null;
  const lower = ch.toLowerCase();
  if (lower >= "a" && lower <= "z") {
    return String.fromCharCode(lower.charCodeAt(0) - 96);
  }
  if (ch === "@") return "\x00";
  if (ch === "[") return "\x1b";
  if (ch === "\\") return "\x1c";
  if (ch === "]") return "\x1d";
  if (ch === "^") return "\x1e";
  if (ch === "_") return "\x1f";
  if (ch === "?") return "\x7f";
  if (ch === " ") return "\0";
  return null;
}

function modsActive(mods: TermMods) {
  return mods.ctrl || mods.alt || mods.shift || mods.caps;
}

/** Apply sticky mobile modifiers to a soft-keyboard chunk; Ctrl/Alt/Shift are one-shot. */
export function applyTermMods(data: string, mods: TermMods): { data: string; mods: TermMods } {
  if (!data || !modsActive(mods)) {
    return { data, mods };
  }
  if (data.length !== 1) return { data, mods };

  const code = data.charCodeAt(0);
  if (code < 32 || code === 127) return { data, mods };

  let ch = data;
  const next: TermMods = { ...mods };

  if (next.caps || next.shift) {
    ch = ch.toUpperCase();
    if (next.shift) next.shift = false;
  }

  if (next.ctrl) {
    const ctrl = controlChar(ch);
    if (ctrl !== null) ch = ctrl;
    next.ctrl = false;
  }

  if (next.alt) {
    ch = `\x1b${ch}`;
    next.alt = false;
  }

  return { data: ch, mods: next };
}

export function termModsChanged(a: TermMods, b: TermMods) {
  return (
    a.ctrl !== b.ctrl ||
    a.alt !== b.alt ||
    a.shift !== b.shift ||
    a.caps !== b.caps ||
    a.num !== b.num ||
    a.scroll !== b.scroll
  );
}
