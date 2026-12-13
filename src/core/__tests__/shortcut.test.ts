import { describe, expect, it } from "vitest";

import { detectPlatform, isMacPlatform } from "../platform";
import {
  formatShortcutKeys,
  formatShortcutLabel,
  isEditableElement,
  matchesShortcutEvent,
  resolveItemShortcutKeys,
} from "../shortcut";

describe("platform detection", () => {
  it("detects mac, windows, linux, and SSR fallback", () => {
    expect(detectPlatform({ platform: "MacIntel" })).toBe("mac");
    expect(detectPlatform({ userAgent: "iPhone OS 18" })).toBe("mac");
    expect(detectPlatform({ userAgentData: { platform: "Windows" } })).toBe(
      "windows",
    );
    expect(detectPlatform({ platform: "Linux x86_64" })).toBe("linux");
    expect(isMacPlatform("mac")).toBe(true);
    expect(isMacPlatform("linux")).toBe(false);
  });
});

describe("formatShortcutKeys & formatShortcutLabel", () => {
  it("formats OS-aware modifier combos on macOS vs Windows/Linux", () => {
    expect(formatShortcutKeys("mod+k", { platform: "mac" })).toEqual([
      "⌘",
      "K",
    ]);
    expect(formatShortcutKeys("mod+k", { platform: "windows" })).toEqual([
      "Ctrl",
      "K",
    ]);
    expect(formatShortcutKeys("mod+k", { platform: "linux" })).toEqual([
      "Ctrl",
      "K",
    ]);
    expect(
      formatShortcutKeys("mod+k", { platform: "mac", style: "text" }),
    ).toEqual(["Cmd", "K"]);
  });

  it("follows platform modifier ordering for multi-modifier combos", () => {
    expect(
      formatShortcutKeys("mod+shift+alt+p", { platform: "mac" }),
    ).toEqual(["⌥", "⇧", "⌘", "P"]);
    expect(
      formatShortcutKeys("mod+shift+alt+p", { platform: "windows" }),
    ).toEqual(["Ctrl", "Alt", "Shift", "P"]);
    expect(formatShortcutKeys("meta+k", { platform: "windows" })).toEqual([
      "Win",
      "K",
    ]);
    expect(formatShortcutKeys("meta+k", { platform: "linux" })).toEqual([
      "Super",
      "K",
    ]);
  });

  it("handles sequences, array inputs, symbol strings, and special keys", () => {
    expect(formatShortcutKeys("g then h", { platform: "mac" })).toEqual([
      "G",
      "then",
      "H",
    ]);
    expect(
      formatShortcutKeys("g then h", {
        platform: "mac",
        sequenceSeparator: "->",
      }),
    ).toEqual(["G", "->", "H"]);
    expect(formatShortcutKeys(["mod", "enter"], { platform: "mac" })).toEqual([
      "⌘",
      "↵",
    ]);
    expect(formatShortcutKeys("⌘⇧P", { platform: "mac" })).toEqual([
      "⌘",
      "⇧",
      "P",
    ]);
    expect(formatShortcutKeys("mod++", { platform: "mac" })).toEqual([
      "⌘",
      "+",
    ]);
    expect(formatShortcutKeys("f12", { platform: "linux" })).toEqual(["F12"]);
  });

  it("formats readable labels via formatShortcutLabel", () => {
    expect(formatShortcutLabel("mod+k", { platform: "mac" })).toBe("⌘K");
    expect(formatShortcutLabel("mod+k", { platform: "windows" })).toBe(
      "Ctrl+K",
    );
    expect(formatShortcutLabel("g then h", { platform: "mac" })).toBe(
      "G then H",
    );
  });

  it("formats Enter and Return consistently across helpers on non-Mac platforms", () => {
    for (const platform of ["windows", "linux"] as const) {
      for (const key of ["enter", "return"] as const) {
        // Default style on non-Mac is "text" -> "Enter" everywhere
        expect(formatShortcutKeys(key, { platform })).toEqual(["Enter"]);
        expect(formatShortcutLabel(key, { platform })).toBe("Enter");
        expect(formatShortcutKeys(`mod+${key}`, { platform })).toEqual([
          "Ctrl",
          "Enter",
        ]);
        expect(formatShortcutLabel(`mod+${key}`, { platform })).toBe(
          "Ctrl+Enter",
        );

        // Explicit text style -> "Enter"
        expect(formatShortcutKeys(key, { platform, style: "text" })).toEqual([
          "Enter",
        ]);
        expect(formatShortcutLabel(key, { platform, style: "text" })).toBe(
          "Enter",
        );

        // Explicit symbols style -> "↵"
        expect(formatShortcutKeys(key, { platform, style: "symbols" })).toEqual(
          ["↵"],
        );
        expect(formatShortcutLabel(key, { platform, style: "symbols" })).toBe(
          "↵",
        );
      }
    }
  });

  it("resolves item shortcut keys with displayKeys > shortcut > displayShortcut precedence", () => {
    expect(
      resolveItemShortcutKeys(
        {
          displayKeys: ["⌘", "⇧", "K"],
          shortcut: "alt+k",
          displayShortcut: "Alt+K",
        },
        { platform: "windows" },
      ),
    ).toEqual(["⌘", "⇧", "K"]);

    expect(
      resolveItemShortcutKeys(
        { shortcut: "mod+k", displayShortcut: "Alt+X" },
        { platform: "windows" },
      ),
    ).toEqual(["Ctrl", "K"]);

    expect(
      resolveItemShortcutKeys(
        { displayShortcut: "⌘P" },
        { platform: "mac" },
      ),
    ).toEqual(["⌘", "P"]);
  });
});

describe("matchesShortcutEvent", () => {
  it("matches mod+k on mac with metaKey and on linux/windows with ctrlKey", () => {
    expect(
      matchesShortcutEvent(
        { key: "k", metaKey: true },
        "mod+k",
        { platform: "mac" },
      ),
    ).toBe(true);
    expect(
      matchesShortcutEvent(
        { key: "k", ctrlKey: true },
        "mod+k",
        { platform: "mac" },
      ),
    ).toBe(false);
    expect(
      matchesShortcutEvent(
        { key: "K", ctrlKey: true },
        "mod+k",
        { platform: "linux" },
      ),
    ).toBe(true);
  });

  it("requires exact modifier matching and ignores IME composition", () => {
    expect(
      matchesShortcutEvent(
        { key: "k", metaKey: true, shiftKey: true },
        "mod+k",
        { platform: "mac" },
      ),
    ).toBe(false);

    expect(
      matchesShortcutEvent(
        { key: "k", metaKey: true, isComposing: true },
        "mod+k",
        { platform: "mac" },
      ),
    ).toBe(false);

    expect(
      matchesShortcutEvent(
        { key: "k", metaKey: true, keyCode: 229 },
        "mod+k",
        { platform: "mac" },
      ),
    ).toBe(false);
  });

  it("supports event.code fallback and shortcut alias arrays", () => {
    expect(
      matchesShortcutEvent(
        { key: "˚", code: "KeyK", altKey: true },
        "alt+k",
        { platform: "mac" },
      ),
    ).toBe(true);

    expect(
      matchesShortcutEvent(
        { key: "p", ctrlKey: true },
        ["mod+k", "ctrl+p"],
        { platform: "mac" },
      ),
    ).toBe(true);
  });
});

describe("isEditableElement", () => {
  it("detects inputs, textareas, selects, and contenteditable elements", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const button = document.createElement("button");

    expect(isEditableElement(input)).toBe(true);
    expect(isEditableElement(textarea)).toBe(true);
    expect(isEditableElement(select)).toBe(true);
    expect(isEditableElement(editable)).toBe(true);
    expect(isEditableElement(button)).toBe(false);
    expect(isEditableElement(null)).toBe(false);
  });
});
