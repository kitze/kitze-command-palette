import { describe, expect, it, vi } from "vitest";

import {
  createHotkeysCommandGroup,
  createHotkeysCommandGroups,
} from "../hotkeys";
import type { HotkeysCommandLikeItem } from "../types";

// Mirrors @kitze/hotkeys's exact exported CommandItem & HotkeyRegistryContextValue shapes
interface KitzeHotkeysCommandItem {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly category: string;
  readonly keywords: readonly string[];
  readonly shortcut: string;
  readonly shortcuts: readonly string[];
  readonly displayKeys: readonly string[];
  readonly displaySteps: readonly (readonly string[])[];
  readonly displayShortcut: string;
  readonly onSelect: () => void;
  readonly disabled: boolean;
  readonly scopes?: readonly string[];
  readonly meta?: Readonly<Record<string, unknown>>;
}

interface KitzeHotkeysToCommandItemsOptions {
  platform?: "mac" | "windows" | "linux";
  includeDisabled?: boolean;
  onAfterSelect?: (item: KitzeHotkeysCommandItem) => void;
}

interface KitzeHotkeysRegistryContextValue {
  readonly hotkeys: readonly unknown[];
  getCommandItems: (
    options?: KitzeHotkeysToCommandItemsOptions,
  ) => KitzeHotkeysCommandItem[];
}

describe("createHotkeysCommandGroup", () => {
  it("converts an array of HotkeysCommandLikeItem into a single CommandGroup", () => {
    const onThemeSelect = vi.fn();
    const items: HotkeysCommandLikeItem[] = [
      {
        id: "toggleTheme",
        label: "Toggle Theme",
        description: "Switch light and dark mode",
        category: "Appearance",
        keywords: ["dark", "light"],
        shortcut: "alt+x",
        displayKeys: ["⌥", "X"],
        displayShortcut: "⌥X",
        onSelect: onThemeSelect,
        disabled: false,
      },
      {
        id: "saveDoc",
        label: "Save Document",
        category: "Editor",
        shortcut: "mod+s",
        disabled: true,
      },
    ];

    const group = createHotkeysCommandGroup(items, {
      id: "app-shortcuts",
      heading: "Shortcuts",
      priority: 5,
    });

    expect(group.id).toBe("app-shortcuts");
    expect(group.heading).toBe("Shortcuts");
    expect(group.priority).toBe(5);
    expect(group.source).toBe("hotkeys");
    expect(group.items).toHaveLength(2);
    expect(group.items[0]).toMatchObject({
      id: "toggleTheme",
      label: "Toggle Theme",
      description: "Switch light and dark mode",
      keywords: ["dark", "light"],
      shortcut: "alt+x",
      displayKeys: ["⌥", "X"],
      displayShortcut: "⌥X",
      disabled: false,
    });

    group.items[0]?.onSelect?.(group.items[0]!);
    expect(onThemeSelect).toHaveBeenCalledTimes(1);
  });

  it("accepts a @kitze/hotkeys registry-like object structurally without type casts", () => {
    const onGoHome = vi.fn();
    const getCommandItems = vi.fn(
      (options?: KitzeHotkeysToCommandItemsOptions): KitzeHotkeysCommandItem[] => [
        {
          id: "goHome",
          label: "Go Home",
          category: "Navigation",
          keywords: ["start"],
          shortcut: "g then h",
          shortcuts: ["g then h"],
          displayKeys: ["G", "then", "H"],
          displaySteps: [["G"], ["H"]],
          displayShortcut: "G then H",
          onSelect: onGoHome,
          disabled: false,
          meta: { platformUsed: options?.platform ?? "default" },
        },
      ],
    );

    const registry: KitzeHotkeysRegistryContextValue = {
      hotkeys: [],
      getCommandItems,
    };

    const group = createHotkeysCommandGroup(registry, {
      getCommandItemsOptions: { platform: "mac" },
    });

    expect(getCommandItems).toHaveBeenCalledWith({ platform: "mac" });
    expect(group.items).toHaveLength(1);
    expect(group.items[0]?.label).toBe("Go Home");
    expect(group.items[0]?.displayKeys).toEqual(["G", "then", "H"]);
    expect(group.items[0]?.meta).toEqual({ platformUsed: "mac" });
    group.items[0]?.onSelect?.(group.items[0]!);
    expect(onGoHome).toHaveBeenCalledTimes(1);
  });

  it("groups items by category with categoryOrder and defaultCategory", () => {
    const items: HotkeysCommandLikeItem[] = [
      { id: "a", label: "Save", category: "Editor" },
      { id: "b", label: "Command Palette", category: "Global" },
      { id: "c", label: "Quick Help" },
      { id: "d", label: "Go Home", category: "Navigation" },
    ];

    const groups = createHotkeysCommandGroup(items, {
      groupByCategory: true,
      categoryOrder: ["Global", "Navigation"],
      defaultCategory: "Other",
      idPrefix: "hk:",
    });

    expect(groups.map((g) => g.heading)).toEqual([
      "Global",
      "Navigation",
      "Editor",
      "Other",
    ]);
    expect(groups.map((g) => g.id)).toEqual([
      "hotkeys:global",
      "hotkeys:navigation",
      "hotkeys:editor",
      "hotkeys:other",
    ]);
    expect(groups[0]?.items[0]?.id).toBe("hk:b");

    const viaHelper = createHotkeysCommandGroups(items, {
      categoryOrder: ["Global"],
    });
    expect(viaHelper[0]?.heading).toBe("Global");
  });

  it("supports includeDisabled, filter, and mapItem hooks", () => {
    const items: HotkeysCommandLikeItem[] = [
      { id: "enabled", label: "Enabled", disabled: false },
      { id: "disabled", label: "Disabled", disabled: true },
      { id: "hidden", label: "Hidden", disabled: false },
    ];

    const group = createHotkeysCommandGroup(items, {
      includeDisabled: false,
      filter: (item) => item.id !== "hidden",
      mapItem: (item) => ({ ...item, badge: "Shortcut" }),
    });

    expect(group.items.map((i) => i.id)).toEqual(["enabled"]);
    expect(group.items[0]?.badge).toBe("Shortcut");
  });

  it("preserves async onSelect promises for both resolution and rejection", async () => {
    let resolved = false;
    const items: HotkeysCommandLikeItem[] = [
      {
        id: "async-ok",
        label: "Async OK",
        onSelect: async () => {
          await Promise.resolve();
          resolved = true;
        },
      },
      {
        id: "async-fail",
        label: "Async Fail",
        onSelect: async () => {
          throw new Error("hotkey async boom");
        },
      },
    ];

    const group = createHotkeysCommandGroup(items);
    const okResult = group.items[0]!.onSelect!(group.items[0]!);
    expect(okResult).toBeInstanceOf(Promise);
    await okResult;
    expect(resolved).toBe(true);

    const failResult = group.items[1]!.onSelect!(group.items[1]!);
    expect(failResult).toBeInstanceOf(Promise);
    await expect(failResult).rejects.toThrow("hotkey async boom");
  });
});
