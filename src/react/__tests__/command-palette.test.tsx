import * as React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CommandPalette,
  CommandPaletteProvider,
  createHotkeysCommandGroup,
  useCommandGroup,
  useCommandPalette,
} from "../../index";
import type { CommandGroup, CommandItem } from "../../core";

afterEach(() => {
  vi.useRealTimers();
});

const baseGroups: CommandGroup[] = [
  {
    id: "actions",
    heading: "Actions",
    items: [
      {
        id: "new-doc",
        label: "New Document",
        description: "Create a blank page",
        shortcut: "mod+n",
        keywords: ["create", "file"],
      },
      {
        id: "disabled-item",
        label: "Disabled Action",
        disabled: true,
      },
      {
        id: "toggle-theme",
        label: "Toggle Theme",
        shortcut: ["alt", "x"],
      },
    ],
  },
  {
    id: "nav",
    heading: "Navigation",
    items: [
      {
        id: "settings",
        label: "Settings",
        href: "/settings",
        displayKeys: ["⌘", ","],
      },
      {
        id: "disabled-last",
        label: "Archived Settings",
        href: "/archived",
        disabled: true,
      },
    ],
  },
];

describe("CommandPaletteProvider & useCommandPalette", () => {
  it("throws when useCommandPalette is called outside CommandPaletteProvider", () => {
    function Broken() {
      useCommandPalette();
      return null;
    }

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Broken />)).toThrow(
      /useCommandPalette must be used within/,
    );
    consoleSpy.mockRestore();
  });

  it("manages open state, query, resetQueryOnClose, and dynamic registerGroup/unregisterGroup", () => {
    const onDynamicSelect = vi.fn();

    function Controls() {
      const {
        open,
        openPalette,
        closePalette,
        togglePalette,
        query,
        setQuery,
        registerGroup,
        unregisterGroup,
      } = useCommandPalette();

      return (
        <div>
          <span data-testid="state">{`${open}:${query}`}</span>
          <button type="button" onClick={openPalette}>
            Open
          </button>
          <button type="button" onClick={closePalette}>
            Close
          </button>
          <button type="button" onClick={togglePalette}>
            Toggle
          </button>
          <button type="button" onClick={() => setQuery("hello")}>
            SetQuery
          </button>
          <button
            type="button"
            onClick={() =>
              registerGroup({
                id: "page-tools",
                heading: "Page Tools",
                items: [
                  {
                    id: "export-pdf",
                    label: "Export PDF",
                    onSelect: onDynamicSelect,
                  },
                ],
              })
            }
          >
            AddGroup
          </button>
          <button
            type="button"
            onClick={() => unregisterGroup("page-tools")}
          >
            RemoveGroup
          </button>
        </div>
      );
    }

    render(
      <CommandPaletteProvider platform="mac">
        <Controls />
        <CommandPalette groups={baseGroups} />
      </CommandPaletteProvider>,
    );

    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByText("Open"));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByText("AddGroup"));
    expect(screen.getByText("Page Tools")).toBeTruthy();
    expect(screen.getByText("Export PDF")).toBeTruthy();

    fireEvent.click(screen.getByText("Export PDF"));
    expect(onDynamicSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByText("Toggle"));
    fireEvent.click(screen.getByText("SetQuery"));
    expect(screen.getByTestId("state").textContent).toBe("true:hello");

    fireEvent.click(screen.getByText("Close"));
    // Query resets on close by default
    expect(screen.getByTestId("state").textContent).toBe("false:");

    fireEvent.click(screen.getByText("Open"));
    fireEvent.click(screen.getByText("RemoveGroup"));
    expect(screen.queryByText("Export PDF")).toBeNull();
  });

  it("registers and cleans up groups declaratively with useCommandGroup", () => {
    function EditorFeature() {
      const group = React.useMemo<CommandGroup>(
        () => ({
          id: "editor",
          heading: "Editor",
          items: [{ id: "format", label: "Format Document" }],
        }),
        [],
      );
      useCommandGroup(group);
      return null;
    }

    function App() {
      const [showEditor, setShowEditor] = React.useState(true);
      return (
        <CommandPaletteProvider defaultOpen>
          <button type="button" onClick={() => setShowEditor(false)}>
            UnmountEditor
          </button>
          {showEditor && <EditorFeature />}
          <CommandPalette groups={baseGroups} />
        </CommandPaletteProvider>
      );
    }

    render(<App />);
    expect(screen.getByText("Format Document")).toBeTruthy();

    fireEvent.click(screen.getByText("UnmountEditor"));
    expect(screen.queryByText("Format Document")).toBeNull();
  });
});

describe("CommandPalette global shortcut & accessibility", () => {
  it("toggles with Cmd+K on Mac and Ctrl+K on Windows/Linux, respecting IME and editable inputs", () => {
    render(
      <div>
        <input aria-label="Page Search" />
        <CommandPalette groups={baseGroups} platform="mac" />
      </div>,
    );

    expect(screen.queryByRole("dialog")).toBeNull();

    // IME composing event is ignored
    fireEvent.keyDown(window, { key: "k", metaKey: true, isComposing: true });
    expect(screen.queryByRole("dialog")).toBeNull();

    // Ctrl+K ignored on Mac
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();

    // Focus inside external input: ignored when allowInInputs=false (default)
    const externalInput = screen.getByLabelText("Page Search");
    externalInput.focus();
    fireEvent.keyDown(externalInput, { key: "k", metaKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();

    // On body: Cmd+K opens palette
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");

    // Pressing Cmd+K inside the palette's own input closes it even with allowInInputs=false
    const combobox = screen.getByRole("combobox");
    expect(document.activeElement).toBe(combobox);
    fireEvent.keyDown(combobox, { key: "k", metaKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("supports Ctrl+K on Windows, custom shortcuts, allowInInputs, and enableGlobalShortcut=false", () => {
    const { rerender } = render(
      <div>
        <input aria-label="External Field" />
        <CommandPalette
          groups={baseGroups}
          platform="windows"
          allowInInputs
        />
      </div>,
    );

    const field = screen.getByLabelText("External Field");
    field.focus();
    fireEvent.keyDown(field, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();

    // Disable global shortcut
    rerender(
      <CommandPalette
        groups={baseGroups}
        platform="windows"
        enableGlobalShortcut={false}
      />,
    );
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();

    // Custom shortcut
    rerender(
      <CommandPalette
        groups={baseGroups}
        platform="windows"
        shortcut="mod+shift+p"
      />,
    );
    fireEvent.keyDown(window, { key: "p", ctrlKey: true, shiftKey: true });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("renders ARIA combobox/listbox/option attributes and OS-aware <kbd> shortcut badges", () => {
    const { rerender } = render(
      <CommandPalette open groups={baseGroups} platform="mac" />,
    );

    const dialog = screen.getByRole("dialog");
    const combobox = screen.getByRole("combobox");
    const listbox = screen.getByRole("listbox");

    expect(dialog.hasAttribute("data-kitze-cp-dialog")).toBe(true);
    expect(combobox.getAttribute("aria-controls")).toBe(listbox.id);
    expect(combobox.getAttribute("aria-expanded")).toBe("true");

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(5);
    expect(combobox.getAttribute("aria-activedescendant")).toBe(options[0]!.id);
    expect(options[0]!.getAttribute("aria-selected")).toBe("true");
    expect(options[1]!.getAttribute("aria-disabled")).toBe("true");

    // Mac kbd badges: mod+n -> ⌘ N, ["alt", "x"] -> ⌥ X, displayKeys -> ⌘ ,
    const kbds = Array.from(
      dialog.querySelectorAll("[data-kitze-cp-kbd]"),
    ).map((el) => el.textContent);
    expect(kbds).toEqual(["⌘", "N", "⌥", "X", "⌘", ","]);

    // Windows kbd badges: mod+n -> Ctrl N, ["alt", "x"] -> Alt X, pre-formatted displayKeys preserved
    rerender(<CommandPalette open groups={baseGroups} platform="windows" />);
    const winKbds = Array.from(
      screen.getByRole("dialog").querySelectorAll("[data-kitze-cp-kbd]"),
    ).map((el) => el.textContent);
    expect(winKbds).toEqual(["Ctrl", "N", "Alt", "X", "⌘", ","]);
  });
});

describe("CommandPalette keyboard navigation, selection, escape & focus trap", () => {
  it("navigates ArrowDown, ArrowUp, Home, End skipping disabled items and wrapping cleanly", () => {
    const scrollMock = vi.fn();
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollMock;

    try {
      render(<CommandPalette open groups={baseGroups} platform="mac" />);

      const combobox = screen.getByRole("combobox");
      const options = screen.getAllByRole("option");
      // Enabled indices are 0 (new-doc), 2 (toggle-theme), 3 (settings). Disabled are 1 and 4.
      expect(combobox.getAttribute("aria-activedescendant")).toBe(
        options[0]!.id,
      );

      // ArrowDown skips index 1 (disabled) -> lands on index 2
      fireEvent.keyDown(combobox, { key: "ArrowDown" });
      expect(combobox.getAttribute("aria-activedescendant")).toBe(
        options[2]!.id,
      );

      // ArrowDown -> index 3
      fireEvent.keyDown(combobox, { key: "ArrowDown" });
      expect(combobox.getAttribute("aria-activedescendant")).toBe(
        options[3]!.id,
      );

      // ArrowDown skips index 4 (disabled) and wraps -> index 0
      fireEvent.keyDown(combobox, { key: "ArrowDown" });
      expect(combobox.getAttribute("aria-activedescendant")).toBe(
        options[0]!.id,
      );

      // ArrowUp wraps backwards skipping index 4 -> index 3
      fireEvent.keyDown(combobox, { key: "ArrowUp" });
      expect(combobox.getAttribute("aria-activedescendant")).toBe(
        options[3]!.id,
      );

      // Home -> index 0
      fireEvent.keyDown(combobox, { key: "Home" });
      expect(combobox.getAttribute("aria-activedescendant")).toBe(
        options[0]!.id,
      );

      // End -> last enabled item (index 3, skipping disabled index 4)
      fireEvent.keyDown(combobox, { key: "End" });
      expect(combobox.getAttribute("aria-activedescendant")).toBe(
        options[3]!.id,
      );

      expect(scrollMock).toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("executes onSelect or falls back to onNavigate(item.href, item) on Enter and click", () => {
    const onSelect = vi.fn();
    const onNavigate = vi.fn();
    const onOpenChange = vi.fn();

    const groups: CommandGroup[] = [
      {
        id: "main",
        heading: "Main",
        items: [
          {
            id: "action",
            label: "Run Action",
            href: "/ignored-when-onSelect-present",
            onSelect,
          },
          {
            id: "link",
            label: "Go Settings",
            href: "/settings",
          },
          {
            id: "disabled",
            label: "Disabled",
            href: "/nope",
            disabled: true,
          },
        ],
      },
    ];

    const { rerender } = render(
      <CommandPalette
        open
        groups={groups}
        onNavigate={onNavigate}
        onOpenChange={onOpenChange}
      />,
    );

    const combobox = screen.getByRole("combobox");
    fireEvent.keyDown(combobox, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]?.[0]?.id).toBe("action");
    expect(onNavigate).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);

    // Clicking disabled item does nothing
    fireEvent.click(screen.getByText("Disabled"));
    expect(onNavigate).not.toHaveBeenCalled();

    // Re-open and select link item via ArrowDown + Enter
    rerender(
      <CommandPalette
        open
        groups={groups}
        onNavigate={onNavigate}
        onOpenChange={onOpenChange}
      />,
    );
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate.mock.calls[0]?.[0]).toBe("/settings");
    expect(onNavigate.mock.calls[0]?.[1]?.id).toBe("link");
  });

  it("supports Escape clear-then-close mode and traps Tab focus while restoring trigger focus on close", () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Launch Palette
          </button>
          <CommandPalette
            open={open}
            onOpenChange={setOpen}
            groups={baseGroups}
            escapeBehavior="clear-then-close"
            renderFooter={({ close }) => (
              <button type="button" onClick={close}>
                Done
              </button>
            )}
          />
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByText("Launch Palette");
    trigger.focus();
    fireEvent.click(trigger);

    const combobox = screen.getByRole("combobox");
    const footerButton = screen.getByText("Done");
    expect(document.activeElement).toBe(combobox);

    // Tab wraps cleanly between focusables inside the dialog
    fireEvent.keyDown(combobox, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(footerButton);

    fireEvent.keyDown(footerButton, { key: "Tab" });
    expect(document.activeElement).toBe(combobox);

    // Type query; first Escape clears query instead of closing
    fireEvent.change(combobox, { target: { value: "theme" } });
    expect((combobox as HTMLInputElement).value).toBe("theme");
    fireEvent.keyDown(combobox, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect((combobox as HTMLInputElement).value).toBe("");

    // Second Escape closes and restores focus to trigger button
    fireEvent.keyDown(combobox, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("CommandPalette asyncSearch, cancellation, loading, error, and empty states", () => {
  it("debounces asyncSearch, passes AbortSignal, cancels stale requests, and merges results", async () => {
    vi.useFakeTimers();

    const resolvers: Array<{
      query: string;
      signal: AbortSignal;
      resolve: (items: CommandItem[]) => void;
    }> = [];

    const asyncSearch = vi.fn(
      (query: string, signal: AbortSignal) =>
        new Promise<CommandItem[]>((resolve) => {
          resolvers.push({ query, signal, resolve });
        }),
    );

    render(
      <CommandPalette
        open
        groups={baseGroups}
        asyncSearch={asyncSearch}
        debounceMs={200}
        minQueryLength={2}
      />,
    );

    const combobox = screen.getByRole("combobox");

    // Below minQueryLength -> never calls asyncSearch
    fireEvent.change(combobox, { target: { value: "a" } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(asyncSearch).not.toHaveBeenCalled();

    // First query: "re"
    fireEvent.change(combobox, { target: { value: "re" } });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(asyncSearch).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(asyncSearch).toHaveBeenCalledTimes(1);
    expect(asyncSearch.mock.calls[0]?.[0]).toBe("re");
    expect(screen.getByRole("status").textContent).toBe("Searching...");

    const firstReq = resolvers[0]!;
    expect(firstReq.signal.aborted).toBe(false);

    // User types a new query before first request resolves -> first AbortSignal aborts!
    fireEvent.change(combobox, { target: { value: "react" } });
    expect(firstReq.signal.aborted).toBe(true);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(asyncSearch).toHaveBeenCalledTimes(2);
    expect(asyncSearch.mock.calls[1]?.[0]).toBe("react");
    const secondReq = resolvers[1]!;

    // Second request resolves first
    await act(async () => {
      secondReq.resolve([
        { id: "r-new", label: "React 19 Release Notes", subtitle: "Articles" },
      ]);
      await Promise.resolve();
    });

    expect(screen.getByText("Search Results")).toBeTruthy();
    expect(screen.getByText("React 19 Release Notes")).toBeTruthy();

    // First request resolves LATE (ignoring AbortSignal) -> MUST be ignored by sequence token
    await act(async () => {
      firstReq.resolve([{ id: "r-stale", label: "Stale Result" }]);
      await Promise.resolve();
    });

    expect(screen.queryByText("Stale Result")).toBeNull();
    expect(screen.getByText("React 19 Release Notes")).toBeTruthy();
  });

  it("handles asyncSearch grouped results, errors with retry, and empty state", async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    let shouldFail = true;

    const asyncSearch = vi.fn(async (query: string) => {
      if (shouldFail) {
        throw new Error("Network down");
      }
      if (query === "empty") {
        return [];
      }
      return [
        {
          id: "people",
          heading: "People",
          items: [{ id: "p1", label: "Kitze", subtitle: "@thekitze" }],
        },
      ] satisfies CommandGroup[];
    });

    render(
      <CommandPalette
        open
        groups={[]}
        asyncSearch={asyncSearch}
        debounceMs={50}
        minQueryLength={2}
        onAsyncSearchError={onError}
        emptyMessage="Nothing found here."
      />,
    );

    const combobox = screen.getByRole("combobox");
    fireEvent.change(combobox, { target: { value: "kitze" } });

    await act(async () => {
      vi.advanceTimersByTime(50);
      await Promise.resolve();
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain("Search failed.");

    // Retry succeeds
    shouldFail = false;
    fireEvent.click(screen.getByText("Retry"));

    await act(async () => {
      vi.advanceTimersByTime(50);
      await Promise.resolve();
    });

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("People")).toBeTruthy();
    expect(screen.getByText("Kitze")).toBeTruthy();

    // Empty async result displays empty state
    fireEvent.change(combobox, { target: { value: "empty" } });
    await act(async () => {
      vi.advanceTimersByTime(50);
      await Promise.resolve();
    });
    expect(screen.getByText("Nothing found here.")).toBeTruthy();
  });
});

describe("CommandPalette customization & @kitze/hotkeys integration", () => {
  it("supports custom renderItem, classNames, unstyled, portal=false, icons, and createHotkeysCommandGroup", () => {
    const onHotkeyRun = vi.fn();
    const hotkeysGroup = createHotkeysCommandGroup([
      {
        id: "openHelp",
        label: "Open Help",
        shortcut: "mod+/",
        displayKeys: ["⌘", "/"],
        onSelect: onHotkeyRun,
      },
    ]);

    function CustomIcon() {
      return <svg data-testid="custom-svg" />;
    }

    const groups: CommandGroup[] = [
      {
        id: "icons",
        heading: "Icons",
        items: [
          { id: "with-comp", label: "Component Icon", icon: CustomIcon },
          { id: "with-emoji", label: "Emoji Icon", icon: "🚀" },
        ],
      },
      hotkeysGroup,
    ];

    const { container } = render(
      <CommandPalette
        open
        groups={groups}
        portal={false}
        unstyled
        className="my-dialog"
        classNames={{
          overlay: "my-overlay",
          input: "my-input",
        }}
        renderItem={({ item, defaultNode, active }) => (
          <div data-custom-active={String(active)}>
            {defaultNode}
            <span data-testid={`tag-${item.id}`}>custom</span>
          </div>
        )}
      />,
    );

    // portal={false} renders directly inside container
    expect(container.querySelector(".my-overlay")).toBeTruthy();
    expect(container.querySelector(".my-dialog")).toBeTruthy();
    expect(container.querySelector(".my-input")).toBeTruthy();
    // unstyled omits default inline styles
    expect(
      (container.querySelector(".my-dialog") as HTMLElement).style.backgroundColor,
    ).toBe("");

    expect(screen.getByTestId("custom-svg")).toBeTruthy();
    expect(screen.getByText("🚀")).toBeTruthy();
    expect(screen.getByTestId("tag-openHelp")).toBeTruthy();

    fireEvent.click(screen.getByText("Open Help"));
    expect(onHotkeyRun).toHaveBeenCalledTimes(1);
  });

  it("handles backdrop clicks, keepOpen, mouse hover, external links, single-element Tab trap, and focus handoff", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const onSelectStay = vi.fn();

    function App() {
      const [open, setOpen] = React.useState(false);
      const secondaryInputRef = React.useRef<HTMLInputElement>(null);

      const items: CommandItem[] = [
        {
          id: "stay",
          label: "Keep Open Action",
          keepOpen: true,
          onSelect: onSelectStay,
        },
        {
          id: "ext",
          label: "External Docs",
          href: "https://example.com/docs",
          external: true,
        },
        {
          id: "focus-other",
          label: "Focus Other Input",
          onSelect: () => {
            secondaryInputRef.current?.focus();
          },
        },
      ];

      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            OpenBtn
          </button>
          <input ref={secondaryInputRef} aria-label="Secondary Input" />
          <CommandPalette
            open={open}
            onOpenChange={setOpen}
            items={items}
            defaultGroupHeading="Quick Actions"
          />
        </div>
      );
    }

    try {
      render(<App />);
      const trigger = screen.getByText("OpenBtn");
      trigger.focus();
      fireEvent.click(trigger);

      expect(screen.getByText("Quick Actions")).toBeTruthy();

      // Single focusable element Tab trap stays on combobox
      const combobox = screen.getByRole("combobox");
      fireEvent.keyDown(combobox, { key: "Tab" });
      expect(document.activeElement).toBe(combobox);

      // keepOpen keeps dialog mounted after click
      fireEvent.click(screen.getByText("Keep Open Action"));
      expect(onSelectStay).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("dialog")).toBeTruthy();

      // Mouse hover updates active option
      const extOption = screen.getByText("External Docs").closest('[role="option"]')!;
      fireEvent.mouseEnter(extOption);
      expect(extOption.getAttribute("aria-selected")).toBe("true");

      // Backdrop click closes dialog and restores focus to trigger
      const overlay = document.querySelector("[data-kitze-cp-overlay]")!;
      fireEvent.mouseDown(overlay);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);

      // Reopen and click external link without onNavigate -> window.open
      fireEvent.click(trigger);
      fireEvent.click(screen.getByText("External Docs"));
      expect(openSpy).toHaveBeenCalledWith(
        "https://example.com/docs",
        "_blank",
        "noopener,noreferrer",
      );

      // Reopen and select item that moves focus to another input -> focus is NOT stolen back
      fireEvent.click(trigger);
      fireEvent.click(screen.getByText("Focus Other Input"));
      expect(document.activeElement).toBe(
        screen.getByLabelText("Secondary Input"),
      );
    } finally {
      openSpy.mockRestore();
    }
  });

  it("ignores AbortError rejections and supports custom renderEmpty, renderLoading, renderError, and asyncPosition", async () => {
    vi.useFakeTimers();
    const onError = vi.fn();

    let mode: "abort" | "fail" | "ok" = "abort";
    const asyncSearch = vi.fn(async () => {
      if (mode === "abort") {
        const err = new Error("Aborted");
        err.name = "AbortError";
        throw err;
      }
      if (mode === "fail") {
        throw new Error("Server 500");
      }
      return [{ id: "async-1", label: "Async Match" }];
    });

    render(
      <CommandPalette
        open
        groups={[
          {
            id: "local",
            heading: "Local",
            items: [{ id: "local-1", label: "Async Local Match" }],
          },
        ]}
        asyncSearch={asyncSearch}
        asyncPosition="before"
        debounceMs={30}
        minQueryLength={2}
        onAsyncSearchError={onError}
        renderLoading={({ query }) => <span>Loading {query}...</span>}
        renderError={({ query, retry }) => (
          <div>
            <span>Failed for {query}</span>
            <button type="button" onClick={retry}>
              Try Again
            </button>
          </div>
        )}
        renderEmpty={({ query }) => <span>Zero matches for {query}</span>}
      />,
    );

    const combobox = screen.getByRole("combobox");
    fireEvent.change(combobox, { target: { value: "async" } });

    // AbortError should NOT trigger error state or callback
    await act(async () => {
      vi.advanceTimersByTime(30);
      await Promise.resolve();
    });
    expect(onError).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();

    // Real error renders custom renderError and retry recovers
    mode = "fail";
    fireEvent.change(combobox, { target: { value: "async " } });
    fireEvent.change(combobox, { target: { value: "async2" } });
    await act(async () => {
      vi.advanceTimersByTime(30);
      await Promise.resolve();
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Failed for async2")).toBeTruthy();

    // Retry switches to ok and places async group BEFORE static group
    mode = "ok";
    fireEvent.change(combobox, { target: { value: "async" } });
    await act(async () => {
      vi.advanceTimersByTime(30);
      await Promise.resolve();
    });
    const headings = Array.from(
      document.querySelectorAll("[data-kitze-cp-group-heading]"),
    ).map((el) => el.textContent);
    expect(headings).toEqual(["Search Results", "Local"]);
  });
});
