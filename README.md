# @kitze/command-palette

Zero-dependency, accessible, framework-agnostic command palette for React 19+ and TypeScript. Ships with pure fuzzy/keyword filtering, OS-aware shortcut badges, dynamic group registration, debounced `AbortSignal` async search, and a structural `@kitze/hotkeys` adapter.

## Features

- **Zero runtime dependencies:** No lock-in to Next.js, Inertia, TanStack Router, tRPC, cmdk, Radix, or `@kitze/*` packages.
- **Accessible by default:** Modal `role="dialog"` (`aria-modal="true"`), ARIA `combobox` + `listbox` + `option` + `aria-activedescendant`, `Tab` focus trap, trigger focus restoration on close, and safe `scrollIntoView`.
- **Global `Cmd+K` / `Ctrl+K` toggle:** Enabled by default, customizable via `shortcut` and `enableGlobalShortcut`, ignores IME composition, and respects editable inputs (configurable with `allowInInputs`).
- **Full keyboard navigation:** `ArrowDown` and `ArrowUp` (skipping disabled items and wrapping cleanly), `Home`, `End`, `Enter` (`onSelect` or `onNavigate`), and configurable `Escape` (`"close"` or `"clear-then-close"`).
- **Pure fuzzy & keyword scoring (`@kitze/command-palette/core`):** Matches `label`, `keywords`, `subtitle`, `description`, group headings, and shortcuts. Prioritizes exact, prefix, word-boundary (including camelCase), contiguous substring, multi-token, and fuzzy subsequence matches while supporting `forceMatch` for pre-matched server results.
- **Debounced async search:** Pass `asyncSearch(query, signal)` with built-in `AbortController` cancellation, sequence-token stale-request protection, `minQueryLength`, loading state, error + retry UI, and seamless merging alongside static groups.
- **Dynamic group registration:** Pages and features can contribute contextual commands dynamically via `CommandPaletteProvider`, `useCommandPalette().registerGroup`, or `useCommandGroup`.
- **Structural `@kitze/hotkeys` adapter:** `createHotkeysCommandGroup` accepts `@kitze/hotkeys` `toCommandItems()` arrays or `useHotkeyRegistry()` directly without depending on `@kitze/hotkeys`.
- **Styling-agnostic:** Clean default inline styles backed by CSS custom properties, plus `unstyled`, `className`, `classNames` slots, `data-kitze-cp-*` attributes, and `renderItem` / `renderEmpty` / `renderLoading` / `renderError` / `renderFooter` overrides.

## Install

```bash
pnpm add @kitze/command-palette
```

Peer dependencies: `react >= 19`, `react-dom >= 19`.

## Quick Start

```tsx
import {
  CommandPalette,
  CommandPaletteProvider,
  useCommandPalette,
  type CommandGroup,
} from "@kitze/command-palette";

const groups: CommandGroup[] = [
  {
    id: "actions",
    heading: "Actions",
    items: [
      {
        id: "new-doc",
        label: "New Document",
        description: "Create a blank page",
        keywords: ["create", "file", "note"],
        shortcut: "mod+n",
        onSelect: () => console.log("Creating document..."),
      },
      {
        id: "toggle-theme",
        label: "Toggle Theme",
        keywords: ["dark", "light", "appearance"],
        shortcut: "alt+x",
        onSelect: () => document.documentElement.classList.toggle("dark"),
      },
    ],
  },
  {
    id: "navigation",
    heading: "Go to",
    items: [
      { id: "dashboard", label: "Dashboard", href: "/dashboard", shortcut: "alt+d" },
      { id: "settings", label: "Settings", href: "/settings", shortcut: "alt+s" },
    ],
  },
];

function OpenButton() {
  const { openPalette } = useCommandPalette();
  return (
    <button type="button" onClick={openPalette}>
      Search commands...
    </button>
  );
}

export function App() {
  return (
    <CommandPaletteProvider>
      <OpenButton />
      <CommandPalette
        groups={groups}
        onNavigate={(href) => {
          window.location.assign(href);
        }}
      />
    </CommandPaletteProvider>
  );
}
```

## Framework Router Examples

### Next.js App Router

```tsx
"use client";

import { useRouter } from "next/navigation";
import { CommandPalette, type CommandGroup } from "@kitze/command-palette";

export function NextCommandPalette({ groups }: { groups: CommandGroup[] }) {
  const router = useRouter();

  return (
    <CommandPalette
      groups={groups}
      onNavigate={(href, item) => {
        if (item.external) {
          window.open(href, "_blank", "noopener,noreferrer");
          return;
        }
        router.push(href);
      }}
    />
  );
}
```

### TanStack Router

```tsx
import { useNavigate } from "@tanstack/react-router";
import { CommandPalette, type CommandGroup } from "@kitze/command-palette";

export function TanStackCommandPalette({ groups }: { groups: CommandGroup[] }) {
  const navigate = useNavigate();

  return (
    <CommandPalette
      groups={groups}
      onNavigate={(href, item) => {
        if (item.external) {
          window.open(href, "_blank", "noopener,noreferrer");
          return;
        }
        void navigate({ to: href });
      }}
    />
  );
}
```

### Laravel + Inertia

```tsx
import { router } from "@inertiajs/react";
import { CommandPalette, type CommandGroup } from "@kitze/command-palette";

export function InertiaCommandPalette({ groups }: { groups: CommandGroup[] }) {
  return (
    <CommandPalette
      groups={groups}
      onNavigate={(href, item) => {
        if (item.external) {
          window.open(href, "_blank", "noopener,noreferrer");
          return;
        }
        router.visit(href);
      }}
    />
  );
}
```

## Dynamic Page Commands

Pages or nested feature components can register commands while mounted and automatically clean them up on unmount:

```tsx
import { useMemo } from "react";
import { useCommandGroup, type CommandGroup } from "@kitze/command-palette";

export function DocumentToolbar({ onExportPdf }: { onExportPdf: () => void }) {
  const docGroup = useMemo<CommandGroup>(
    () => ({
      id: "document-actions",
      heading: "Current Document",
      priority: 10,
      items: [
        {
          id: "export-pdf",
          label: "Export as PDF",
          keywords: ["download", "print"],
          onSelect: onExportPdf,
        },
      ],
    }),
    [onExportPdf],
  );

  useCommandGroup(docGroup);

  return null;
}
```

You can also register and unregister imperatively with `useCommandPalette()`:

```tsx
const { registerGroup, unregisterGroup } = useCommandPalette();
const cleanup = registerGroup(docGroup);
// later: cleanup() or unregisterGroup("document-actions")
```

## Integration with `@kitze/hotkeys`

`createHotkeysCommandGroup` adapts `@kitze/hotkeys` registries or `toCommandItems()` arrays via structural typing, with zero package dependency between them:

```tsx
import { useMemo } from "react";
import { useHotkeyRegistry } from "@kitze/hotkeys/react";
import {
  CommandPalette,
  createHotkeysCommandGroup,
  type CommandGroup,
} from "@kitze/command-palette";

export function AppCommandPalette({ staticGroups }: { staticGroups: CommandGroup[] }) {
  const hotkeyRegistry = useHotkeyRegistry();

  const groups = useMemo(() => {
    const hotkeyGroups = createHotkeysCommandGroup(hotkeyRegistry, {
      groupByCategory: true,
      categoryOrder: ["Global", "Navigation", "Editor"],
    });
    return [...staticGroups, ...hotkeyGroups];
  }, [hotkeyRegistry, staticGroups]);

  return <CommandPalette groups={groups} />;
}
```

Pass `groupByCategory: false` (the default) to place all hotkeys into a single `"Keyboard Shortcuts"` group, or pass the static output of `toCommandItems(appHotkeys, handlers)` directly.

## Debounced Async Search

Return either grouped `CommandGroup[]` or a flat `CommandItem[]`. Stale requests are automatically aborted via `AbortSignal` and guarded by an internal request sequence token.

```tsx
import { CommandPalette, type CommandGroup } from "@kitze/command-palette";

export function SearchablePalette({ staticGroups }: { staticGroups: CommandGroup[] }) {
  return (
    <CommandPalette
      groups={staticGroups}
      debounceMs={180}
      minQueryLength={2}
      asyncSearch={async (query, signal) => {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal,
        });
        if (!res.ok) {
          throw new Error(`Search failed (${res.status})`);
        }
        const data: {
          people: Array<{ id: string; name: string; handle: string; href: string }>;
          posts: Array<{ id: string; title: string; excerpt: string; href: string }>;
        } = await res.json();

        return [
          {
            id: "people",
            heading: "People",
            items: data.people.map((person) => ({
              id: person.id,
              label: person.name,
              subtitle: person.handle,
              href: person.href,
            })),
          },
          {
            id: "posts",
            heading: "Posts",
            items: data.posts.map((post) => ({
              id: post.id,
              label: post.title,
              description: post.excerpt,
              href: post.href,
            })),
          },
        ];
      }}
      onNavigate={(href) => {
        window.location.assign(href);
      }}
    />
  );
}
```

## Styling & Customization

Out of the box, `<CommandPalette />` ships with minimal inline styles customizable via CSS custom properties (`--kitze-cp-bg`, `--kitze-cp-fg`, `--kitze-cp-border`, `--kitze-cp-muted`, `--kitze-cp-active-bg`, `--kitze-cp-overlay-bg`, `--kitze-cp-kbd-bg`, `--kitze-cp-badge-bg`, `--kitze-cp-error-fg`).

For full Tailwind CSS or CSS Modules control, set `unstyled` and style each slot with `classNames` or target `[data-kitze-cp-*]` attributes:

```tsx
<CommandPalette
  groups={groups}
  unstyled
  classNames={{
    overlay: "fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-24 p-4",
    dialog: "w-full max-w-lg overflow-hidden rounded-xl border bg-white shadow-2xl dark:bg-zinc-900",
    header: "border-b px-4 py-3",
    input: "w-full bg-transparent text-sm outline-none",
    list: "max-h-96 overflow-y-auto p-2",
    groupHeading: "px-2 py-1 text-xs font-semibold uppercase text-zinc-500",
    item: "flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm cursor-pointer",
    itemActive: "bg-zinc-100 dark:bg-zinc-800",
    itemDisabled: "opacity-40 cursor-not-allowed",
    shortcuts: "ml-auto flex items-center gap-1",
    kbd: "rounded border px-1.5 py-0.5 font-mono text-xs text-zinc-500",
    empty: "py-8 text-center text-sm text-zinc-500",
  }}
/>
```

## API Reference

### `<CommandPalette />` Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `open` | `boolean` | Provider or local state | Controlled open state. |
| `defaultOpen` | `boolean` | `false` | Initial open state when used standalone. |
| `onOpenChange` | `(open: boolean) => void` | `undefined` | Called when open state changes. |
| `query` | `string` | Provider or local state | Controlled search query. |
| `onQueryChange` | `(query: string) => void` | `undefined` | Called when search query changes. |
| `resetQueryOnClose` | `boolean` | `true` | Clears query when the palette closes. |
| `groups` | `readonly CommandGroup[]` | `undefined` | Static command groups. |
| `items` | `readonly CommandItem[]` | `undefined` | Shorthand flat command list wrapped in one group. |
| `defaultGroupHeading` | `string` | `"Commands"` | Heading used for `items` shorthand. |
| `includeRegisteredGroups` | `boolean` | `true` | Merges groups from `<CommandPaletteProvider />`. |
| `filterOptions` | `FilterCommandGroupsOptions` | `undefined` | Options passed to `filterCommandGroups`. |
| `onNavigate` | `(href: string, item: CommandItem) => void` | `undefined` | Router-agnostic navigation handler for `item.href`. |
| `onSelectItem` | `(item: CommandItem) => void` | `undefined` | Observer invoked after any item executes. |
| `enableGlobalShortcut` | `boolean` | `true` | Enables global keyboard toggle listener. |
| `shortcut` | `CommandShortcut` | `"mod+k"` | Global toggle shortcut combo or alias array. |
| `allowInInputs` | `boolean` | `false` | Allow global shortcut when focus is in external form fields. |
| `platform` | `"mac" \| "windows" \| "linux"` | Auto-detected | Explicit OS platform override. |
| `shortcutDisplayStyle` | `"symbols" \| "text"` | Platform default | Keycap display style for `<kbd>` badges. |
| `escapeBehavior` | `"close" \| "clear-then-close"` | `"close"` | Action performed when pressing `Escape`. |
| `closeOnBackdropClick` | `boolean` | `true` | Close when clicking outside the dialog. |
| `closeOnSelect` | `boolean` | `true` | Close after executing a command (unless `item.keepOpen`). |
| `asyncSearch` | `(query: string, signal: AbortSignal) => Promise<AsyncSearchResult>` | `undefined` | Debounced asynchronous search function. |
| `debounceMs` | `number` | `180` | Debounce delay in ms before invoking `asyncSearch`. |
| `minQueryLength` | `number` | `2` | Minimum trimmed characters before calling `asyncSearch`. |
| `asyncGroupId` | `string` | `"async-search"` | Group ID when `asyncSearch` returns flat `CommandItem[]`. |
| `asyncGroupHeading` | `string` | `"Search Results"` | Group heading when `asyncSearch` returns flat `CommandItem[]`. |
| `asyncGroupPriority` | `number` | `undefined` | Default priority applied to async groups. |
| `asyncPosition` | `"after" \| "before"` | `"after"` | Placement of async groups relative to static groups. |
| `onAsyncSearchError` | `(error: unknown, query: string) => void` | `undefined` | Called when `asyncSearch` rejects (excluding aborts). |
| `placeholder` | `string` | `"Type a command or search..."` | Search input placeholder. |
| `ariaLabel` | `string` | `"Command Palette"` | Accessible label for the dialog. |
| `emptyMessage` | `ReactNode` | `"No matching commands."` | Default empty state content. |
| `loadingMessage` | `ReactNode` | `"Searching..."` | Default loading state content. |
| `errorMessage` | `ReactNode` | `"Search failed."` | Default error state content. |
| `retryLabel` | `string` | `"Retry"` | Default retry button label. |
| `portal` | `boolean \| HTMLElement \| null` | `true` | Portal container (`document.body` when `true`, inline when `false`). |
| `unstyled` | `boolean` | `false` | Omit all default inline styles. |
| `className` | `string` | `undefined` | Class name applied to the dialog element. |
| `classNames` | `CommandPaletteClassNames` | `undefined` | Slot class overrides (`overlay`, `dialog`, `input`, `item`, `kbd`, etc.). |
| `styles` | `CommandPaletteStyles` | `undefined` | Slot inline style overrides. |
| `renderItem` | `(ctx: CommandPaletteRenderItemContext) => ReactNode` | `undefined` | Custom item renderer. |
| `renderEmpty` | `(ctx: CommandPaletteRenderEmptyContext) => ReactNode` | `undefined` | Custom empty state renderer. |
| `renderLoading` | `(ctx: CommandPaletteRenderLoadingContext) => ReactNode` | `undefined` | Custom loading state renderer. |
| `renderError` | `(ctx: CommandPaletteRenderErrorContext) => ReactNode` | `undefined` | Custom error state renderer with `retry()`. |
| `renderFooter` | `(ctx: CommandPaletteRenderFooterContext) => ReactNode` | `undefined` | Optional footer renderer. |

### `useCommandPalette()` Context Value

| Property | Type | Description |
| --- | --- | --- |
| `open` | `boolean` | Current open state. |
| `setOpen` | `(open: boolean) => void` | Set open state directly. |
| `openPalette` | `() => void` | Open the palette. |
| `closePalette` | `() => void` | Close the palette. |
| `togglePalette` | `() => void` | Toggle open state. |
| `query` | `string` | Current search query. |
| `setQuery` | `(query: string) => void` | Update search query. |
| `platform` | `CommandPlatform` | Resolved OS platform. |
| `registeredGroups` | `readonly CommandGroup[]` | Active dynamically registered groups. |
| `registerGroup` | `(group: CommandGroup) => () => void` | Register or update a dynamic group; returns cleanup function. |
| `unregisterGroup` | `(id: string) => void` | Unregister a dynamic group by ID. |

### Core Utilities (`@kitze/command-palette/core`)

| Export | Description |
| --- | --- |
| `filterCommandItems(items, query, options?)` | Pure fuzzy, word-boundary, substring, and keyword scorer returning `ScoredCommandItem[]`. |
| `filterCommandGroups(groups, query, options?)` | Filters groups, strips hidden/empty groups, and orders by priority and optional score. |
| `scoreCommandItem(item, query, options?)` | Scores a single `CommandItem` against a query. |
| `scoreTextMatch(text, query, options?)` | Pure text matcher returning `{ score, indices }`. |
| `createHotkeysCommandGroup(source, options?)` | Adapts `@kitze/hotkeys` `toCommandItems()` or registry objects into `CommandGroup` or `CommandGroup[]`. |
| `createHotkeysCommandGroups(source, options?)` | Always returns `CommandGroup[]` grouped by hotkey category. |
| `formatShortcutKeys(shortcut, options?)` | Formats shortcut strings or token arrays into OS-aware `<kbd>` token arrays. |
| `formatShortcutLabel(shortcut, options?)` | Formats a shortcut into a single readable string (`"⌘K"`, `"Ctrl+K"`). |
| `resolveItemShortcutKeys(item, options?)` | Resolves keycap tokens from `displayKeys`, `shortcut`, or `displayShortcut`. |
| `matchesShortcutEvent(event, shortcut, options?)` | Native `KeyboardEvent` shortcut matcher with IME guard and `event.code` fallback. |
| `detectPlatform(navigatorLike?)` / `isMacPlatform(platform?)` | SSR-safe platform detection helpers. |

## Subpath Exports

| Import Path | Contents | RSC / Node Safe |
| --- | --- | --- |
| `@kitze/command-palette` | Everything from `./core` + `./react` | Client (`"use client"`) |
| `@kitze/command-palette/core` | Pure filtering, scoring, shortcut formatting, `@kitze/hotkeys` adapter, and TypeScript types | Yes (no `"use client"`, no React import) |
| `@kitze/command-palette/react` | `CommandPaletteProvider`, `useCommandPalette`, `useOptionalCommandPalette`, `useCommandGroup`, `CommandPalette` | Client (`"use client"`) |

## License

MIT. See [LICENSE](LICENSE).
