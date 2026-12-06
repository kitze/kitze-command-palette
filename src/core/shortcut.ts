import { detectPlatform } from "./platform";
import type {
  CommandItem,
  CommandPlatform,
  CommandShortcut,
  CommandShortcutDisplayStyle,
  FormatShortcutOptions,
} from "./types";

export interface KeyboardEventLike {
  readonly key: string;
  readonly code?: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
  readonly isComposing?: boolean;
  readonly keyCode?: number;
}

export interface ParsedShortcutStep {
  readonly key: string;
  readonly mod: boolean;
  readonly meta: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
}

const MAC_SYMBOLS: Readonly<Record<string, string>> = {
  mod: "⌘",
  meta: "⌘",
  cmd: "⌘",
  command: "⌘",
  super: "⌘",
  win: "⌘",
  ctrl: "⌃",
  control: "⌃",
  alt: "⌥",
  opt: "⌥",
  option: "⌥",
  shift: "⇧",
  enter: "↵",
  return: "↵",
  escape: "⎋",
  esc: "⎋",
  backspace: "⌫",
  delete: "⌦",
  del: "⌦",
  tab: "⇥",
  " ": "Space",
  space: "Space",
  spacebar: "Space",
  arrowup: "↑",
  up: "↑",
  arrowdown: "↓",
  down: "↓",
  arrowleft: "←",
  left: "←",
  arrowright: "→",
  right: "→",
  pageup: "PgUp",
  pagedown: "PgDn",
  home: "Home",
  end: "End",
  capslock: "Caps",
  insert: "Ins",
  plus: "+",
  minus: "-",
  comma: ",",
  period: ".",
  slash: "/",
};

const MAC_TEXT_LABELS: Readonly<Record<string, string>> = {
  mod: "Cmd",
  meta: "Cmd",
  cmd: "Cmd",
  command: "Cmd",
  super: "Cmd",
  win: "Cmd",
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Option",
  opt: "Option",
  option: "Option",
  shift: "Shift",
  enter: "Enter",
  return: "Enter",
  escape: "Esc",
  esc: "Esc",
  backspace: "Backspace",
  delete: "Del",
  del: "Del",
  tab: "Tab",
  " ": "Space",
  space: "Space",
  spacebar: "Space",
  arrowup: "↑",
  up: "↑",
  arrowdown: "↓",
  down: "↓",
  arrowleft: "←",
  left: "←",
  arrowright: "→",
  right: "→",
  pageup: "PgUp",
  pagedown: "PgDn",
  home: "Home",
  end: "End",
  capslock: "Caps",
  insert: "Ins",
  plus: "+",
  minus: "-",
  comma: ",",
  period: ".",
  slash: "/",
};

const NON_MAC_LABELS: Readonly<Record<string, string>> = {
  mod: "Ctrl",
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Alt",
  opt: "Alt",
  option: "Alt",
  shift: "Shift",
  enter: "↵",
  return: "↵",
  escape: "Esc",
  esc: "Esc",
  backspace: "Backspace",
  delete: "Del",
  del: "Del",
  tab: "Tab",
  " ": "Space",
  space: "Space",
  spacebar: "Space",
  arrowup: "↑",
  up: "↑",
  arrowdown: "↓",
  down: "↓",
  arrowleft: "←",
  left: "←",
  arrowright: "→",
  right: "→",
  pageup: "PgUp",
  pagedown: "PgDn",
  home: "Home",
  end: "End",
  capslock: "Caps",
  insert: "Ins",
  plus: "+",
  minus: "-",
  comma: ",",
  period: ".",
  slash: "/",
};

const NON_MAC_TEXT_OVERRIDES: Readonly<Record<string, string>> = {
  enter: "Enter",
  return: "Enter",
};

const KEY_ALIASES: Readonly<Record<string, string>> = {
  esc: "escape",
  return: "enter",
  del: "delete",
  space: " ",
  spacebar: " ",
  up: "arrowup",
  down: "arrowdown",
  left: "arrowleft",
  right: "arrowright",
  plus: "+",
  minus: "-",
  comma: ",",
  period: ".",
  slash: "/",
  backslash: "\\",
};

const SYMBOL_CHAR_REGEX = /^[⌘⌥⇧⌃↵⌫⌦⎋⇥↑↓←→␣]$/u;
const CONTAINS_SYMBOL_REGEX = /[⌘⌥⇧⌃↵⌫⌦⎋⇥↑↓←→]/u;

function normalizeMatchKey(raw: string): string {
  if (raw === " ") {
    return " ";
  }
  const lower = raw.trim().toLowerCase();
  return KEY_ALIASES[lower] ?? lower;
}

function normalizeEventCode(code?: string): string {
  if (!code) {
    return "";
  }
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3).toLowerCase();
  }
  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5);
  }
  const map: Readonly<Record<string, string>> = {
    Space: " ",
    Enter: "enter",
    Escape: "escape",
    Backspace: "backspace",
    Delete: "delete",
    Tab: "tab",
    ArrowUp: "arrowup",
    ArrowDown: "arrowdown",
    ArrowLeft: "arrowleft",
    ArrowRight: "arrowright",
    Slash: "/",
    Backslash: "\\",
    Period: ".",
    Comma: ",",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Semicolon: ";",
    Quote: "'",
    Backquote: "`",
  };
  return map[code] ?? code.toLowerCase();
}

/**
 * Formats a single shortcut token (e.g. `"mod"`, `"shift"`, `"k"`, `"enter"`)
 * for the given OS platform and display style.
 */
export function formatShortcutToken(
  token: string,
  options?: Pick<FormatShortcutOptions, "platform" | "style">,
): string {
  if (!token) {
    return "";
  }

  const trimmed = token === " " ? " " : token.trim();
  if (!trimmed) {
    return "";
  }

  if (SYMBOL_CHAR_REGEX.test(trimmed)) {
    return trimmed;
  }

  const platform = options?.platform ?? detectPlatform();
  const explicitStyle = options?.style;
  const style: CommandShortcutDisplayStyle =
    explicitStyle ?? (platform === "mac" ? "symbols" : "text");
  const lower = trimmed === " " ? " " : trimmed.toLowerCase();

  if (platform === "mac") {
    const table = style === "symbols" ? MAC_SYMBOLS : MAC_TEXT_LABELS;
    if (lower in table) {
      return table[lower]!;
    }
  } else {
    if (
      lower === "meta" ||
      lower === "cmd" ||
      lower === "command" ||
      lower === "super" ||
      lower === "win" ||
      lower === "windows"
    ) {
      return platform === "windows" ? "Win" : "Super";
    }
    if (explicitStyle === "text" && lower in NON_MAC_TEXT_OVERRIDES) {
      return NON_MAC_TEXT_OVERRIDES[lower]!;
    }
    if (lower in NON_MAC_LABELS) {
      return NON_MAC_LABELS[lower]!;
    }
  }

  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(lower)) {
    return lower.toUpperCase();
  }

  if (lower.length === 1 && lower >= "a" && lower <= "z") {
    return lower.toUpperCase();
  }

  return trimmed;
}

function splitPlusTokens(stepStr: string): string[] {
  const trimmed = stepStr.trim();
  if (!trimmed) {
    return [];
  }
  if (trimmed === "+") {
    return ["+"];
  }

  const parts: string[] = [];
  let current = "";

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (ch === "+") {
      if (current.trim()) {
        parts.push(current.trim());
        current = "";
      } else if (i === trimmed.length - 1 || trimmed[i + 1] === "+") {
        // Handle trailing/explicit "+" key like "mod++"
        parts.push("+");
      }
    } else {
      current += ch;
    }
  }

  if (current.trim()) {
    parts.push(current.trim());
  }

  return parts;
}

/**
 * Parses a single shortcut combo string (e.g. `"mod+shift+k"`, `"alt+x"`)
 * into a structured modifier + key representation.
 */
export function parseShortcutStep(combo: string): ParsedShortcutStep {
  const tokens = splitPlusTokens(combo);
  let mod = false;
  let meta = false;
  let ctrl = false;
  let alt = false;
  let shift = false;
  let key = "";

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === "mod") {
      mod = true;
    } else if (
      lower === "meta" ||
      lower === "cmd" ||
      lower === "command" ||
      lower === "super" ||
      lower === "win" ||
      lower === "windows"
    ) {
      meta = true;
    } else if (lower === "ctrl" || lower === "control") {
      ctrl = true;
    } else if (lower === "alt" || lower === "opt" || lower === "option") {
      alt = true;
    } else if (lower === "shift") {
      shift = true;
    } else {
      key = token;
    }
  }

  return { key, mod, meta, ctrl, alt, shift };
}

function formatParsedStep(
  step: ParsedShortcutStep,
  options?: Pick<FormatShortcutOptions, "platform" | "style">,
): string[] {
  const platform = options?.platform ?? detectPlatform();
  const tokens: string[] = [];

  if (platform === "mac") {
    if (step.ctrl) tokens.push(formatShortcutToken("ctrl", options));
    if (step.alt) tokens.push(formatShortcutToken("alt", options));
    if (step.shift) tokens.push(formatShortcutToken("shift", options));
    if (step.mod || step.meta) tokens.push(formatShortcutToken("mod", options));
  } else {
    if (step.mod || step.ctrl) tokens.push(formatShortcutToken("ctrl", options));
    if (step.alt) tokens.push(formatShortcutToken("alt", options));
    if (step.shift) tokens.push(formatShortcutToken("shift", options));
    if (step.meta) tokens.push(formatShortcutToken("meta", options));
  }

  if (step.key) {
    tokens.push(formatShortcutToken(step.key, options));
  }

  return tokens;
}

/**
 * Formats a shortcut string or token array into an array of OS-aware display
 * keycap tokens suitable for rendering `<kbd>` badges.
 *
 * Examples:
 * - `formatShortcutKeys("mod+k", { platform: "mac" })` -> `["⌘", "K"]`
 * - `formatShortcutKeys("mod+k", { platform: "windows" })` -> `["Ctrl", "K"]`
 * - `formatShortcutKeys("mod+shift+p", { platform: "mac" })` -> `["⇧", "⌘", "P"]`
 * - `formatShortcutKeys("g then h", { platform: "mac" })` -> `["G", "then", "H"]`
 * - `formatShortcutKeys(["mod", "k"], { platform: "linux" })` -> `["Ctrl", "K"]`
 */
export function formatShortcutKeys(
  shortcut: CommandShortcut,
  options?: FormatShortcutOptions,
): string[] {
  if (Array.isArray(shortcut)) {
    return shortcut
      .map((token) => formatShortcutToken(token, options))
      .filter(Boolean);
  }

  const raw = (shortcut as string).trim();
  if (!raw) {
    return [];
  }

  // Handle already-symbolized compact strings such as "⌘K" or "⌘⇧P"
  if (!raw.includes("+") && CONTAINS_SYMBOL_REGEX.test(raw)) {
    const matches =
      raw.match(/[⌘⌥⇧⌃↵⌫⌦⎋⇥↑↓←→]|[^⌘⌥⇧⌃↵⌫⌦⎋⇥↑↓←→\s]+/gu) ?? [];
    return matches
      .map((segment) => formatShortcutToken(segment, options))
      .filter(Boolean);
  }

  const rawSteps = raw
    .split(/\s+then\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);

  if (rawSteps.length === 0) {
    return [];
  }

  const sequenceSeparator = (options?.sequenceSeparator ?? "then").trim();
  const output: string[] = [];

  rawSteps.forEach((stepStr, index) => {
    const parsed = parseShortcutStep(stepStr);
    const formatted = formatParsedStep(parsed, options);
    output.push(...formatted);
    if (sequenceSeparator && index < rawSteps.length - 1) {
      output.push(sequenceSeparator);
    }
  });

  return output;
}

/**
 * Formats a shortcut into a single readable string (e.g. `"⌘K"` on macOS,
 * `"Ctrl+K"` on Windows/Linux).
 */
export function formatShortcutLabel(
  shortcut: CommandShortcut,
  options?: FormatShortcutOptions & { readonly separator?: string },
): string {
  const platform = options?.platform ?? detectPlatform();
  const style: CommandShortcutDisplayStyle =
    options?.style ?? (platform === "mac" ? "symbols" : "text");
  const separator =
    options?.separator ?? (platform === "mac" && style === "symbols" ? "" : "+");
  const seqSep = (options?.sequenceSeparator ?? "then").trim();

  const keys = formatShortcutKeys(shortcut, {
    platform,
    style,
    sequenceSeparator: seqSep,
  });

  if (keys.length === 0) {
    return "";
  }

  if (seqSep && keys.includes(seqSep)) {
    const groups: string[][] = [[]];
    for (const token of keys) {
      if (token === seqSep) {
        groups.push([]);
      } else {
        groups[groups.length - 1]!.push(token);
      }
    }
    return groups
      .map((group) => group.join(separator))
      .filter(Boolean)
      .join(` ${seqSep} `);
  }

  return keys.join(separator);
}

/**
 * Resolves the display keycap tokens for a `CommandItem`, honoring explicit
 * `displayKeys` first, then raw `shortcut`, then `displayShortcut`.
 */
export function resolveItemShortcutKeys(
  item: Pick<CommandItem, "shortcut" | "displayKeys" | "displayShortcut">,
  options?: FormatShortcutOptions,
): string[] {
  if (item.displayKeys && item.displayKeys.length > 0) {
    return [...item.displayKeys];
  }
  if (item.shortcut !== undefined) {
    return formatShortcutKeys(item.shortcut, options);
  }
  if (item.displayShortcut) {
    return formatShortcutKeys(item.displayShortcut, options);
  }
  return [];
}

/**
 * Checks whether a `KeyboardEvent` matches a shortcut string (or list of alias
 * combos such as `["mod+k", "ctrl+p"]`). Ignores IME composition events.
 */
export function matchesShortcutEvent(
  event: KeyboardEventLike,
  shortcut: CommandShortcut,
  options?: { readonly platform?: CommandPlatform },
): boolean {
  if (event.isComposing || event.keyCode === 229) {
    return false;
  }

  const platform = options?.platform ?? detectPlatform();
  const combos: readonly string[] = Array.isArray(shortcut)
    ? shortcut
    : [shortcut as string];

  const eventKey = normalizeMatchKey(event.key);
  const eventCode = normalizeEventCode(event.code);

  for (const combo of combos) {
    const trimmed = combo.trim();
    if (!trimmed) {
      continue;
    }

    const parsed = parseShortcutStep(trimmed);
    const expectedMeta = parsed.meta || (parsed.mod && platform === "mac");
    const expectedCtrl = parsed.ctrl || (parsed.mod && platform !== "mac");
    const expectedAlt = parsed.alt;
    const expectedShift = parsed.shift;

    if (
      Boolean(event.metaKey) !== expectedMeta ||
      Boolean(event.ctrlKey) !== expectedCtrl ||
      Boolean(event.altKey) !== expectedAlt ||
      Boolean(event.shiftKey) !== expectedShift
    ) {
      continue;
    }

    const targetKey = normalizeMatchKey(parsed.key);
    if (!targetKey) {
      continue;
    }

    if (eventKey === targetKey || (eventCode && eventCode === targetKey)) {
      return true;
    }
  }

  return false;
}

/**
 * Returns `true` when the given event target is an editable form control or
 * contenteditable host.
 */
export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") {
    return false;
  }

  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };

  if (el.isContentEditable) {
    return true;
  }

  const contentEditableAttr = el.getAttribute?.("contenteditable");
  if (
    contentEditableAttr === "" ||
    contentEditableAttr === "true" ||
    contentEditableAttr === "plaintext-only"
  ) {
    return true;
  }

  const tagName = el.tagName?.toUpperCase();
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true;
  }

  if (typeof el.closest === "function") {
    if (el.closest('[contenteditable="true"], [contenteditable=""]')) {
      return true;
    }
  }

  return false;
}
