import * as React from "react";
import { createPortal } from "react-dom";

import { filterCommandGroups } from "../core/filter";
import { detectPlatform } from "../core/platform";
import {
  isEditableElement,
  matchesShortcutEvent,
  resolveItemShortcutKeys,
} from "../core/shortcut";
import type {
  AsyncSearchFn,
  AsyncSearchResult,
  CommandGroup,
  CommandItem,
  CommandItemBase,
  CommandMatchField,
  CommandPlatform,
  CommandShortcut,
  CommandShortcutDisplayStyle,
  ExecutableCommandItem,
  FilterCommandGroupsOptions,
  FilteredCommandGroup,
  ScoredCommandItem,
} from "../core/types";
import {
  useCommandPaletteRegistryActions,
  useOptionalCommandPalette,
} from "./context";
import {
  cx,
  getFocusableElements,
  normalizeAsyncSearchResult,
  renderCommandIcon,
  safeScrollIntoView,
} from "./utils";

export interface CommandPaletteClassNames {
  overlay?: string;
  dialog?: string;
  header?: string;
  input?: string;
  list?: string;
  group?: string;
  groupHeading?: string;
  item?: string;
  itemActive?: string;
  itemDisabled?: string;
  itemIcon?: string;
  itemContent?: string;
  itemLabel?: string;
  itemDescription?: string;
  itemSubtitle?: string;
  itemBadge?: string;
  shortcuts?: string;
  kbd?: string;
  loading?: string;
  error?: string;
  retryButton?: string;
  empty?: string;
  footer?: string;
}

export interface CommandPaletteStyles {
  overlay?: React.CSSProperties;
  dialog?: React.CSSProperties;
  header?: React.CSSProperties;
  input?: React.CSSProperties;
  list?: React.CSSProperties;
  group?: React.CSSProperties;
  groupHeading?: React.CSSProperties;
  item?: React.CSSProperties;
  itemActive?: React.CSSProperties;
  itemDisabled?: React.CSSProperties;
  itemIcon?: React.CSSProperties;
  itemContent?: React.CSSProperties;
  itemLabel?: React.CSSProperties;
  itemDescription?: React.CSSProperties;
  itemSubtitle?: React.CSSProperties;
  itemBadge?: React.CSSProperties;
  shortcuts?: React.CSSProperties;
  kbd?: React.CSSProperties;
  loading?: React.CSSProperties;
  error?: React.CSSProperties;
  retryButton?: React.CSSProperties;
  empty?: React.CSSProperties;
  footer?: React.CSSProperties;
}

export interface CommandPaletteRenderItemContext<
  TItem extends CommandItemBase = CommandItem,
> {
  readonly item: TItem;
  readonly group: FilteredCommandGroup<TItem>;
  readonly score: number;
  readonly matchedField: CommandMatchField;
  readonly matchIndices?: readonly (readonly [number, number])[];
  readonly active: boolean;
  readonly disabled: boolean;
  readonly shortcutKeys: readonly string[];
  /** Default inner content node for composing or wrapping. */
  readonly defaultNode: React.ReactNode;
}

export interface CommandPaletteRenderEmptyContext {
  readonly query: string;
  readonly minQueryLength: number;
  readonly hasAsyncSearch: boolean;
}

export interface CommandPaletteRenderLoadingContext {
  readonly query: string;
}

export interface CommandPaletteRenderErrorContext {
  readonly error: unknown;
  readonly query: string;
  readonly retry: () => void;
}

export interface CommandPaletteRenderFooterContext<
  TItem extends CommandItemBase = CommandItem,
> {
  readonly query: string;
  readonly totalItems: number;
  readonly activeItem: TItem | null;
  readonly close: () => void;
}

export type CommandPaletteEscapeBehavior = "close" | "clear-then-close";

export interface CommandPaletteProps<
  TItem extends ExecutableCommandItem<TItem> = CommandItem,
> {
  /** Controlled open state. Falls back to `<CommandPaletteProvider>` or internal state. */
  open?: boolean;
  /** Initial open state when used standalone and uncontrolled. @default false */
  defaultOpen?: boolean;
  /** Callback fired when open state changes. */
  onOpenChange?: (open: boolean) => void;
  /** Controlled search query. Falls back to `<CommandPaletteProvider>` or internal state. */
  query?: string;
  /** Callback fired when search query changes. */
  onQueryChange?: (query: string) => void;
  /** Clear the query when the palette closes. @default true */
  resetQueryOnClose?: boolean;
  /** Static command groups to display. */
  groups?: readonly CommandGroup<TItem>[];
  /** Convenience flat list of items wrapped into a single group. */
  items?: readonly TItem[];
  /** Group heading used when `items` shorthand is provided. @default "Commands" */
  defaultGroupHeading?: string;
  /** Merge dynamic groups registered in `<CommandPaletteProvider>`. @default true */
  includeRegisteredGroups?: boolean;
  /** Options forwarded to `filterCommandGroups`. */
  filterOptions?: FilterCommandGroupsOptions;
  /** Router-agnostic navigation callback invoked for items with `href` and no `onSelect`. */
  onNavigate?: (href: string, item: TItem) => void;
  /** Optional observer invoked after an item executes successfully. */
  onSelectItem?: (item: TItem) => void;
  /** Optional error handler invoked when a command's `onSelect` (or `onNavigate`) throws or rejects. */
  onCommandError?: (error: unknown, item: TItem) => void;
  /** Enable the global keyboard shortcut listener (default `Cmd+K` / `Ctrl+K`). @default true */
  enableGlobalShortcut?: boolean;
  /**
   * Global toggle shortcut combo or alias list.
   * @default "mod+k"
   */
  shortcut?: CommandShortcut;
  /**
   * Allow the global shortcut to toggle the palette while focus is inside an
   * external `<input>`, `<textarea>`, `<select>`, or `contenteditable` element.
   * Pressing the shortcut inside the palette's own search input always closes it.
   * @default false
   */
  allowInInputs?: boolean;
  /** Explicit OS platform override for shortcut matching and `<kbd>` formatting. */
  platform?: CommandPlatform;
  /** Symbol glyphs vs text labels for `<kbd>` badges. */
  shortcutDisplayStyle?: CommandShortcutDisplayStyle;
  /**
   * Behavior when pressing `Escape`:
   * - `"close"`: close immediately
   * - `"clear-then-close"`: clear non-empty query first, close when empty
   * @default "close"
   */
  escapeBehavior?: CommandPaletteEscapeBehavior;
  /** Close when clicking the backdrop overlay outside the dialog. @default true */
  closeOnBackdropClick?: boolean;
  /** Close automatically after selecting an item (unless `item.keepOpen` is `true`). @default true */
  closeOnSelect?: boolean;
  /**
   * Debounced asynchronous search function receiving `(query, AbortSignal)`.
   * Return either `CommandGroup[]` or flat `CommandItem[]`.
   */
  asyncSearch?: AsyncSearchFn<TItem>;
  /**
   * Semantic identity key for `asyncSearch` (e.g. active workspace ID or backend key).
   * Changing this key aborts pending requests, clears stale results, and re-runs the search.
   */
  asyncSearchKey?: unknown;
  /** Debounce delay in milliseconds before calling `asyncSearch`. @default 180 */
  debounceMs?: number;
  /** Minimum trimmed query length required to trigger `asyncSearch`. @default 2 */
  minQueryLength?: number;
  /** Group ID used when `asyncSearch` returns flat `CommandItem[]`. @default "async-search" */
  asyncGroupId?: string;
  /** Group heading used when `asyncSearch` returns flat `CommandItem[]`. @default "Search Results" */
  asyncGroupHeading?: string;
  /** Optional priority applied to async groups that do not define one. */
  asyncGroupPriority?: number;
  /** Where to place async groups relative to static groups. @default "after" */
  asyncPosition?: "after" | "before";
  /** Optional callback invoked when `asyncSearch` rejects (excluding aborts). */
  onAsyncSearchError?: (error: unknown, query: string) => void;
  /** Placeholder text for the search input. @default "Type a command or search..." */
  placeholder?: string;
  /** Accessible name for the modal dialog. @default "Command Palette" */
  ariaLabel?: string;
  /** Accessible name for the combobox input (defaults to `placeholder`). */
  inputAriaLabel?: string;
  /** Accessible name for the listbox. @default "Commands" */
  listAriaLabel?: string;
  /** Default content rendered when no commands match. @default "No matching commands." */
  emptyMessage?: React.ReactNode;
  /** Default content rendered while `asyncSearch` is in flight. @default "Searching..." */
  loadingMessage?: React.ReactNode;
  /** Default content rendered when `asyncSearch` fails. @default "Search failed." */
  errorMessage?: React.ReactNode;
  /** Label for the default retry button in error state. @default "Retry" */
  retryLabel?: string;
  /** Render the dialog inside a React portal (`document.body` by default). Pass `false` for inline rendering or a custom `HTMLElement`. @default true */
  portal?: boolean | HTMLElement | null;
  /** Disable all default inline styles for 100% custom CSS / Tailwind styling. @default false */
  unstyled?: boolean;
  /** Class name applied to the dialog element. */
  className?: string;
  /** Fine-grained slot class names. */
  classNames?: CommandPaletteClassNames;
  /** Fine-grained inline style overrides per slot. */
  styles?: CommandPaletteStyles;
  /** Custom item body renderer. */
  renderItem?: (
    context: CommandPaletteRenderItemContext<TItem>,
  ) => React.ReactNode;
  /** Custom empty state renderer. */
  renderEmpty?: (context: CommandPaletteRenderEmptyContext) => React.ReactNode;
  /** Custom loading state renderer. */
  renderLoading?: (
    context: CommandPaletteRenderLoadingContext,
  ) => React.ReactNode;
  /** Custom error state renderer. */
  renderError?: (context: CommandPaletteRenderErrorContext) => React.ReactNode;
  /** Optional footer slot rendered at the bottom of the dialog. */
  renderFooter?: (
    context: CommandPaletteRenderFooterContext<TItem>,
  ) => React.ReactNode;
}

interface FlatOptionEntry<TItem extends CommandItemBase> {
  readonly optionId: string;
  readonly group: FilteredCommandGroup<TItem>;
  readonly scored: ScoredCommandItem<TItem>;
}

interface ActiveOptionKey {
  readonly groupId: string;
  readonly itemId: string;
}

type AsyncStatus = "idle" | "debouncing" | "loading" | "success" | "error";

interface AsyncSearchState<TItem extends CommandItemBase> {
  readonly status: AsyncStatus;
  readonly query: string;
  readonly searchKey: unknown;
  readonly groups: readonly CommandGroup<TItem>[];
  readonly error: unknown;
}

const DEFAULT_STYLES: Readonly<
  Record<keyof CommandPaletteStyles, React.CSSProperties>
> = {
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 50,
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "center",
    padding: "min(14vh, 96px) 16px 16px",
    backgroundColor: "var(--kitze-cp-overlay-bg, rgba(0, 0, 0, 0.5))",
  },
  dialog: {
    width: "100%",
    maxWidth: "560px",
    maxHeight: "min(75vh, 560px)",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: "12px",
    backgroundColor: "var(--kitze-cp-bg, #ffffff)",
    color: "var(--kitze-cp-fg, #111827)",
    border: "1px solid var(--kitze-cp-border, #e5e7eb)",
    boxShadow: "0 20px 50px rgba(0, 0, 0, 0.25)",
    fontFamily: "inherit",
  },
  header: {
    display: "flex",
    alignItems: "center",
    borderBottom: "1px solid var(--kitze-cp-border, #e5e7eb)",
    padding: "12px 16px",
  },
  input: {
    width: "100%",
    border: "none",
    outline: "none",
    background: "transparent",
    color: "inherit",
    fontSize: "15px",
    lineHeight: 1.4,
  },
  list: {
    overflowY: "auto",
    padding: "8px",
    flex: "1 1 auto",
  },
  group: {
    padding: "4px 0",
  },
  groupHeading: {
    padding: "6px 10px 4px",
    fontSize: "11px",
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: "var(--kitze-cp-muted, #6b7280)",
  },
  item: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    padding: "8px 10px",
    borderRadius: "8px",
    cursor: "pointer",
    userSelect: "none",
    fontSize: "14px",
    lineHeight: 1.35,
  },
  itemActive: {
    backgroundColor: "var(--kitze-cp-active-bg, #f3f4f6)",
  },
  itemDisabled: {
    opacity: 0.45,
    cursor: "not-allowed",
  },
  itemIcon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    width: "18px",
    height: "18px",
  },
  itemContent: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    flex: "1 1 auto",
  },
  itemLabel: {
    fontWeight: 500,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  itemDescription: {
    fontSize: "12px",
    color: "var(--kitze-cp-muted, #6b7280)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  itemSubtitle: {
    fontSize: "12px",
    color: "var(--kitze-cp-muted, #6b7280)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  itemBadge: {
    fontSize: "11px",
    padding: "2px 6px",
    borderRadius: "9999px",
    backgroundColor: "var(--kitze-cp-badge-bg, #f3f4f6)",
    color: "var(--kitze-cp-muted, #4b5563)",
    flexShrink: 0,
  },
  shortcuts: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    marginLeft: "auto",
    flexShrink: 0,
  },
  kbd: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "20px",
    height: "20px",
    padding: "0 5px",
    borderRadius: "4px",
    border: "1px solid var(--kitze-cp-border, #d1d5db)",
    backgroundColor: "var(--kitze-cp-kbd-bg, #f9fafb)",
    color: "var(--kitze-cp-muted, #4b5563)",
    fontSize: "11px",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    lineHeight: 1,
  },
  loading: {
    padding: "16px 12px",
    textAlign: "center",
    fontSize: "13px",
    color: "var(--kitze-cp-muted, #6b7280)",
  },
  error: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    padding: "10px 12px",
    fontSize: "13px",
    color: "var(--kitze-cp-error-fg, #b91c1c)",
  },
  retryButton: {
    border: "1px solid currentColor",
    borderRadius: "6px",
    background: "transparent",
    color: "inherit",
    padding: "4px 10px",
    fontSize: "12px",
    cursor: "pointer",
  },
  empty: {
    padding: "24px 12px",
    textAlign: "center",
    fontSize: "13px",
    color: "var(--kitze-cp-muted, #6b7280)",
  },
  footer: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "8px",
    borderTop: "1px solid var(--kitze-cp-border, #e5e7eb)",
    padding: "8px 16px",
    fontSize: "12px",
    color: "var(--kitze-cp-muted, #6b7280)",
  },
};

function findFirstEnabledIndex<TItem extends CommandItemBase>(
  list: readonly FlatOptionEntry<TItem>[],
): number {
  for (let i = 0; i < list.length; i++) {
    if (!list[i]!.scored.item.disabled) {
      return i;
    }
  }
  return -1;
}

function findLastEnabledIndex<TItem extends CommandItemBase>(
  list: readonly FlatOptionEntry<TItem>[],
): number {
  for (let i = list.length - 1; i >= 0; i--) {
    if (!list[i]!.scored.item.disabled) {
      return i;
    }
  }
  return -1;
}

function findNextEnabledIndex<TItem extends CommandItemBase>(
  list: readonly FlatOptionEntry<TItem>[],
  currentIndex: number,
  delta: 1 | -1,
): number {
  const len = list.length;
  if (len === 0) {
    return -1;
  }

  const start = currentIndex;
  if (start < 0 || start >= len) {
    return delta === 1
      ? findFirstEnabledIndex(list)
      : findLastEnabledIndex(list);
  }

  for (let step = 1; step <= len; step++) {
    const candidate = (start + delta * step + len) % len;
    if (!list[candidate]!.scored.item.disabled) {
      return candidate;
    }
  }

  return -1;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/**
 * Accessible, framework-agnostic React 19 command palette dialog supporting
 * fuzzy/keyword filtering, global `Cmd+K` / `Ctrl+K` toggle, full keyboard
 * navigation, focus trap & restoration, dynamic group registration, and
 * debounced `AbortSignal`-backed async search.
 */
export function CommandPalette<
  TItem extends ExecutableCommandItem<TItem> = CommandItem,
>({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  query: queryProp,
  onQueryChange,
  resetQueryOnClose: resetQueryOnCloseProp,
  groups: groupsProp,
  items: itemsProp,
  defaultGroupHeading = "Commands",
  includeRegisteredGroups = true,
  filterOptions,
  onNavigate,
  onSelectItem,
  onCommandError,
  enableGlobalShortcut = true,
  shortcut = "mod+k",
  allowInInputs = false,
  platform: platformProp,
  shortcutDisplayStyle,
  escapeBehavior = "close",
  closeOnBackdropClick = true,
  closeOnSelect = true,
  asyncSearch,
  asyncSearchKey,
  debounceMs = 180,
  minQueryLength = 2,
  asyncGroupId = "async-search",
  asyncGroupHeading = "Search Results",
  asyncGroupPriority,
  asyncPosition = "after",
  onAsyncSearchError,
  placeholder = "Type a command or search...",
  ariaLabel = "Command Palette",
  inputAriaLabel,
  listAriaLabel = "Commands",
  emptyMessage = "No matching commands.",
  loadingMessage = "Searching...",
  errorMessage = "Search failed.",
  retryLabel = "Retry",
  portal = true,
  unstyled = false,
  className,
  classNames,
  styles,
  renderItem,
  renderEmpty,
  renderLoading,
  renderError,
  renderFooter,
}: CommandPaletteProps<TItem>): React.ReactElement | null {
  const provider = useOptionalCommandPalette();
  const registryActions = useCommandPaletteRegistryActions();
  const baseId = React.useId();
  const listboxId = `${baseId}-listbox`;

  const [mounted, setMounted] = React.useState(false);
  const [detectedPlatform, setDetectedPlatform] =
    React.useState<CommandPlatform>("linux");

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (platformProp !== undefined || provider?.platform !== undefined) {
      return;
    }
    const next = detectPlatform();
    setDetectedPlatform((prev) => (prev === next ? prev : next));
  }, [platformProp, provider?.platform]);

  const [localOpen, setLocalOpen] = React.useState(defaultOpen);
  const [localQuery, setLocalQuery] = React.useState("");

  const isOpen = openProp ?? provider?.open ?? localOpen;
  const query = queryProp ?? provider?.query ?? localQuery;
  const trimmedQuery = query.trim();

  const resolvedPlatform: CommandPlatform =
    platformProp ?? provider?.platform ?? detectedPlatform;

  const isPortalMode = Boolean(portal);
  const isRendered = isOpen && (!isPortalMode || mounted);

  const onQueryChangeRef = React.useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;

  const setQueryValue = React.useCallback(
    (next: string) => {
      if (queryProp === undefined) {
        if (provider) {
          provider.setQuery(next);
        } else {
          setLocalQuery(next);
        }
      }
      onQueryChangeRef.current?.(next);
    },
    [queryProp, provider],
  );

  const setOpenValue = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) {
        if (provider) {
          provider.setOpen(next);
        } else {
          setLocalOpen(next);
        }
      }
      onOpenChange?.(next);
    },
    [openProp, provider, onOpenChange],
  );

  const providerOwnsOpenAndQuery =
    provider !== null && openProp === undefined && queryProp === undefined;

  // Coordinate explicit resetQueryOnClose override with CommandPaletteProvider
  React.useEffect(() => {
    if (!registryActions || !providerOwnsOpenAndQuery) {
      return;
    }
    registryActions.setResetQueryOnCloseOverride(resetQueryOnCloseProp);
    return () => {
      registryActions.setResetQueryOnCloseOverride(undefined);
    };
  }, [registryActions, providerOwnsOpenAndQuery, resetQueryOnCloseProp]);

  // Reset query on an actual committed open -> closed transition
  const prevOpenForResetRef = React.useRef(isOpen);
  React.useEffect(() => {
    const wasOpen = prevOpenForResetRef.current;
    prevOpenForResetRef.current = isOpen;
    if (!wasOpen || isOpen) {
      return;
    }
    const shouldReset = resetQueryOnCloseProp ?? true;
    if (!shouldReset) {
      return;
    }
    if (providerOwnsOpenAndQuery) {
      // Provider owns resetting its own query; only notify CommandPalette's own onQueryChange if provided.
      onQueryChangeRef.current?.("");
    } else {
      setQueryValue("");
    }
  }, [isOpen, resetQueryOnCloseProp, providerOwnsOpenAndQuery, setQueryValue]);

  const dialogRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const optionRefs = React.useRef<Map<string, HTMLElement>>(new Map());
  const previousActiveElementRef = React.useRef<HTMLElement | null>(null);
  const wasOpenRef = React.useRef(false);

  const restoreFocus = React.useCallback(() => {
    wasOpenRef.current = false;
    const prev = previousActiveElementRef.current;
    previousActiveElementRef.current = null;
    if (prev && prev.isConnected && typeof document !== "undefined") {
      const currentActive = document.activeElement;
      if (
        !currentActive ||
        currentActive === document.body ||
        dialogRef.current?.contains(currentActive)
      ) {
        prev.focus();
      }
    }
  }, []);

  // Refs for stable global shortcut listener
  const shortcutStateRef = React.useRef({
    isOpen,
    setOpenValue,
    shortcut,
    allowInInputs,
    platform: resolvedPlatform,
  });
  shortcutStateRef.current = {
    isOpen,
    setOpenValue,
    shortcut,
    allowInInputs,
    platform: resolvedPlatform,
  };

  React.useEffect(() => {
    if (!enableGlobalShortcut || typeof window === "undefined") {
      return;
    }

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }

      const state = shortcutStateRef.current;
      if (
        !matchesShortcutEvent(event, state.shortcut, {
          platform: state.platform,
        })
      ) {
        return;
      }

      const target = event.target;
      const isInsidePalette =
        state.isOpen &&
        dialogRef.current !== null &&
        target instanceof Node &&
        dialogRef.current.contains(target);

      if (!isInsidePalette && !state.allowInInputs && isEditableElement(target)) {
        return;
      }

      event.preventDefault();
      if (event.repeat) {
        return;
      }

      state.setOpenValue(!state.isOpen);
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
    };
  }, [enableGlobalShortcut]);

  // Focus input when dialog renders open, and restore focus to trigger on close
  React.useEffect(() => {
    if (isRendered && !wasOpenRef.current) {
      wasOpenRef.current = true;
      if (typeof document !== "undefined") {
        const active = document.activeElement;
        previousActiveElementRef.current =
          active instanceof HTMLElement &&
          !dialogRef.current?.contains(active)
            ? active
            : null;
      }
      inputRef.current?.focus();
    } else if (!isRendered && wasOpenRef.current) {
      restoreFocus();
    }
  }, [isRendered, restoreFocus]);

  // Also restore focus if the palette is unmounted directly while open
  React.useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        restoreFocus();
      }
    };
  }, [restoreFocus]);

  // Async search state & stale-request cancellation (query + key scoped)
  const [asyncState, setAsyncState] = React.useState<AsyncSearchState<TItem>>({
    status: "idle",
    query: "",
    searchKey: asyncSearchKey,
    groups: [],
    error: null,
  });
  const [retryNonce, setRetryNonce] = React.useState(0);

  const asyncSearchRef = React.useRef(asyncSearch);
  asyncSearchRef.current = asyncSearch;

  const onAsyncSearchErrorRef = React.useRef(onAsyncSearchError);
  onAsyncSearchErrorRef.current = onAsyncSearchError;

  const asyncConfigRef = React.useRef({
    asyncGroupId,
    asyncGroupHeading,
    asyncGroupPriority,
  });
  asyncConfigRef.current = {
    asyncGroupId,
    asyncGroupHeading,
    asyncGroupPriority,
  };

  const requestSeqRef = React.useRef(0);
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const hasAsyncSearch = typeof asyncSearch === "function";

  React.useEffect(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;

    if (!isOpen || !hasAsyncSearch || trimmedQuery.length < minQueryLength) {
      requestSeqRef.current += 1;
      setAsyncState({
        status: "idle",
        query: trimmedQuery,
        searchKey: asyncSearchKey,
        groups: [],
        error: null,
      });
      return;
    }

    const seq = ++requestSeqRef.current;
    setAsyncState({
      status: "debouncing",
      query: trimmedQuery,
      searchKey: asyncSearchKey,
      groups: [],
      error: null,
    });

    const runSearch = () => {
      const searchFn = asyncSearchRef.current;
      if (!searchFn || seq !== requestSeqRef.current) {
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setAsyncState({
        status: "loading",
        query: trimmedQuery,
        searchKey: asyncSearchKey,
        groups: [],
        error: null,
      });

      let searchPromise: Promise<AsyncSearchResult<TItem>>;
      try {
        searchPromise = Promise.resolve(
          searchFn(trimmedQuery, controller.signal),
        );
      } catch (syncError: unknown) {
        searchPromise = Promise.reject(syncError);
      }

      searchPromise
        .then((result) => {
          if (controller.signal.aborted || seq !== requestSeqRef.current) {
            return;
          }
          const cfg = asyncConfigRef.current;
          const normalized = normalizeAsyncSearchResult<TItem>(result, {
            groupId: cfg.asyncGroupId,
            heading: cfg.asyncGroupHeading,
            priority: cfg.asyncGroupPriority,
          });
          setAsyncState({
            status: "success",
            query: trimmedQuery,
            searchKey: asyncSearchKey,
            groups: normalized,
            error: null,
          });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || seq !== requestSeqRef.current) {
            return;
          }
          if (
            typeof error === "object" &&
            error !== null &&
            (error as { name?: string }).name === "AbortError"
          ) {
            setAsyncState({
              status: "idle",
              query: trimmedQuery,
              searchKey: asyncSearchKey,
              groups: [],
              error: null,
            });
            return;
          }
          setAsyncState({
            status: "error",
            query: trimmedQuery,
            searchKey: asyncSearchKey,
            groups: [],
            error,
          });
          onAsyncSearchErrorRef.current?.(error, trimmedQuery);
        });
    };

    const delay = Math.max(0, debounceMs);
    if (delay === 0) {
      runSearch();
      return () => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        requestSeqRef.current += 1;
      };
    }

    const timer = window.setTimeout(runSearch, delay);
    return () => {
      window.clearTimeout(timer);
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      requestSeqRef.current += 1;
    };
  }, [
    isOpen,
    hasAsyncSearch,
    asyncSearchKey,
    trimmedQuery,
    minQueryLength,
    debounceMs,
    retryNonce,
  ]);

  const retryAsyncSearch = React.useCallback(() => {
    inputRef.current?.focus();
    setRetryNonce((n) => n + 1);
  }, []);

  const asyncEligible =
    isOpen && hasAsyncSearch && trimmedQuery.length >= minQueryLength;
  const asyncMatchesCurrent =
    asyncEligible &&
    asyncState.query === trimmedQuery &&
    Object.is(asyncState.searchKey, asyncSearchKey);

  const effectiveAsyncStatus: AsyncStatus = !asyncEligible
    ? "idle"
    : asyncMatchesCurrent
      ? asyncState.status
      : "debouncing";

  const activeAsyncGroups: readonly CommandGroup<TItem>[] =
    asyncMatchesCurrent && asyncState.status === "success"
      ? asyncState.groups
      : [];

  // Combine static, shorthand items, dynamically registered, and async groups
  const combinedGroups = React.useMemo<readonly CommandGroup<TItem>[]>(() => {
    const localGroups: CommandGroup<TItem>[] = [];

    if (groupsProp && groupsProp.length > 0) {
      localGroups.push(...groupsProp);
    }

    if (itemsProp && itemsProp.length > 0) {
      localGroups.push({
        id: "default-items",
        heading: defaultGroupHeading,
        items: itemsProp,
        source: "static",
      });
    }

    if (includeRegisteredGroups && provider?.registeredGroups.length) {
      localGroups.push(
        ...(provider.registeredGroups as unknown as readonly CommandGroup<TItem>[]),
      );
    }

    if (activeAsyncGroups.length === 0) {
      return localGroups;
    }

    return asyncPosition === "before"
      ? [...activeAsyncGroups, ...localGroups]
      : [...localGroups, ...activeAsyncGroups];
  }, [
    groupsProp,
    itemsProp,
    defaultGroupHeading,
    includeRegisteredGroups,
    provider?.registeredGroups,
    activeAsyncGroups,
    asyncPosition,
  ]);

  const filteredGroups = React.useMemo(
    () => filterCommandGroups(combinedGroups, query, filterOptions),
    [combinedGroups, query, filterOptions],
  );

  const flatOptions = React.useMemo<readonly FlatOptionEntry<TItem>[]>(() => {
    const list: FlatOptionEntry<TItem>[] = [];
    let counter = 0;
    for (const group of filteredGroups) {
      for (const scored of group.items) {
        list.push({
          optionId: `${baseId}-opt-${counter}`,
          group,
          scored,
        });
        counter += 1;
      }
    }
    return list;
  }, [filteredGroups, baseId]);

  const [activeIndex, setActiveIndex] = React.useState<number>(-1);
  const lastQueryRef = React.useRef(query);
  const activeKeyRef = React.useRef<ActiveOptionKey | null>(null);

  // Sync active option index when open state, query, or filtered options change
  React.useEffect(() => {
    if (!isOpen) {
      setActiveIndex(-1);
      activeKeyRef.current = null;
      return;
    }

    const queryChanged = lastQueryRef.current !== query;
    lastQueryRef.current = query;

    const currentKey = activeKeyRef.current;
    if (!queryChanged && currentKey) {
      const preservedIndex = flatOptions.findIndex(
        (entry) =>
          entry.group.id === currentKey.groupId &&
          entry.scored.item.id === currentKey.itemId &&
          !entry.scored.item.disabled,
      );
      if (preservedIndex !== -1) {
        setActiveIndex(preservedIndex);
        return;
      }
    }

    const firstEnabled = findFirstEnabledIndex(flatOptions);
    setActiveIndex(firstEnabled);
    activeKeyRef.current =
      firstEnabled !== -1
        ? {
            groupId: flatOptions[firstEnabled]!.group.id,
            itemId: flatOptions[firstEnabled]!.scored.item.id,
          }
        : null;
  }, [isOpen, query, flatOptions]);

  const activeEntry =
    activeIndex >= 0 && activeIndex < flatOptions.length
      ? flatOptions[activeIndex]!
      : null;

  // Scroll active option into view safely (jsdom-compatible)
  React.useEffect(() => {
    if (!isRendered || !activeEntry) {
      return;
    }
    const el = optionRefs.current.get(activeEntry.optionId);
    safeScrollIntoView(el);
  }, [isRendered, activeEntry]);

  const setActiveByIndex = React.useCallback(
    (nextIndex: number) => {
      setActiveIndex(nextIndex);
      if (nextIndex >= 0 && nextIndex < flatOptions.length) {
        const entry = flatOptions[nextIndex]!;
        activeKeyRef.current = {
          groupId: entry.group.id,
          itemId: entry.scored.item.id,
        };
      } else {
        activeKeyRef.current = null;
      }
    },
    [flatOptions],
  );

  const executeItem = React.useCallback(
    (item: TItem) => {
      if (item.disabled) {
        return;
      }

      const shouldClose = closeOnSelect && !item.keepOpen;
      if (shouldClose) {
        setOpenValue(false);
      }

      const handleError = (error: unknown) => {
        onCommandError?.(error, item);
      };

      if (item.onSelect) {
        try {
          const result = item.onSelect(item);
          if (isPromiseLike(result)) {
            void Promise.resolve(result).then(
              () => {
                onSelectItem?.(item);
              },
              handleError,
            );
            return;
          }
        } catch (error: unknown) {
          handleError(error);
          return;
        }
        onSelectItem?.(item);
        return;
      }

      if (item.href) {
        try {
          if (onNavigate) {
            onNavigate(item.href, item);
          } else if (item.external && typeof window !== "undefined") {
            window.open(item.href, "_blank", "noopener,noreferrer");
          }
        } catch (error: unknown) {
          handleError(error);
          return;
        }
      }

      onSelectItem?.(item);
    },
    [closeOnSelect, setOpenValue, onNavigate, onSelectItem, onCommandError],
  );

  const handleDialogKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229
    ) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (escapeBehavior === "clear-then-close" && query.length > 0) {
        setQueryValue("");
        inputRef.current?.focus();
      } else {
        setOpenValue(false);
      }
      return;
    }

    if (event.key === "Tab" && dialogRef.current) {
      const focusables = getFocusableElements(dialogRef.current);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      if (focusables.length === 1) {
        event.preventDefault();
        focusables[0]!.focus();
        return;
      }

      const activeEl =
        typeof document !== "undefined"
          ? (document.activeElement as HTMLElement | null)
          : null;
      const currentIdx = activeEl ? focusables.indexOf(activeEl) : -1;

      if (event.shiftKey) {
        if (currentIdx <= 0) {
          event.preventDefault();
          focusables[focusables.length - 1]!.focus();
        }
      } else {
        if (currentIdx === -1 || currentIdx >= focusables.length - 1) {
          event.preventDefault();
          focusables[0]!.focus();
        }
      }
      return;
    }

    // Scope command navigation and Enter execution strictly to the combobox input
    if (event.target !== inputRef.current) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = findNextEnabledIndex(flatOptions, activeIndex, 1);
      setActiveByIndex(next);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = findNextEnabledIndex(flatOptions, activeIndex, -1);
      setActiveByIndex(prev);
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      setActiveByIndex(findFirstEnabledIndex(flatOptions));
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      setActiveByIndex(findLastEnabledIndex(flatOptions));
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      if (activeEntry && !activeEntry.scored.item.disabled) {
        executeItem(activeEntry.scored.item);
      }
    }
  };

  const slotStyle = (
    slot: keyof CommandPaletteStyles,
    extra?: React.CSSProperties,
  ): React.CSSProperties | undefined => {
    const base = unstyled ? undefined : DEFAULT_STYLES[slot];
    const override = styles?.[slot];
    if (!base && !override && !extra) {
      return undefined;
    }
    return { ...base, ...extra, ...override };
  };

  if (!isRendered) {
    return null;
  }

  const isLoading = effectiveAsyncStatus === "loading";
  const isPendingAsync =
    effectiveAsyncStatus === "loading" || effectiveAsyncStatus === "debouncing";
  const showError = effectiveAsyncStatus === "error";
  const showEmpty =
    flatOptions.length === 0 && !isPendingAsync && !showError;

  // Map optionId lookup cleanly while rendering grouped structure
  let runningOptionIndex = 0;

  const dialogContent = (
    <div
      data-kitze-cp-overlay=""
      data-state="open"
      className={classNames?.overlay}
      style={slotStyle("overlay")}
      onMouseDown={(event) => {
        if (closeOnBackdropClick && event.target === event.currentTarget) {
          setOpenValue(false);
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        data-kitze-cp-dialog=""
        data-state="open"
        data-platform={resolvedPlatform}
        className={cx(className, classNames?.dialog)}
        style={slotStyle("dialog")}
        onKeyDown={handleDialogKeyDown}
      >
        <div
          data-kitze-cp-header=""
          className={classNames?.header}
          style={slotStyle("header")}
        >
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={true}
            aria-autocomplete="list"
            aria-controls={listboxId}
            aria-activedescendant={activeEntry?.optionId}
            aria-label={inputAriaLabel ?? placeholder}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={placeholder}
            value={query}
            onChange={(event) => setQueryValue(event.target.value)}
            data-kitze-cp-input=""
            className={classNames?.input}
            style={slotStyle("input")}
          />
        </div>

        {showError && (
          <div
            role="alert"
            data-kitze-cp-error=""
            className={classNames?.error}
            style={slotStyle("error")}
          >
            {renderError ? (
              renderError({
                error: asyncState.error,
                query: trimmedQuery,
                retry: retryAsyncSearch,
              })
            ) : (
              <>
                <span>{errorMessage}</span>
                <button
                  type="button"
                  data-kitze-cp-retry=""
                  className={classNames?.retryButton}
                  style={slotStyle("retryButton")}
                  onClick={retryAsyncSearch}
                >
                  {retryLabel}
                </button>
              </>
            )}
          </div>
        )}

        <div
          id={listboxId}
          role="listbox"
          aria-label={listAriaLabel}
          data-kitze-cp-list=""
          className={classNames?.list}
          style={slotStyle(
            "list",
            !unstyled && filteredGroups.length === 0
              ? { padding: 0, flex: "0 0 auto" }
              : undefined,
          )}
        >
          {filteredGroups.map((group, groupIndex) => {
            const headingId = `${baseId}-group-${groupIndex}`;
            return (
              <div
                key={group.id}
                role="group"
                aria-labelledby={headingId}
                data-kitze-cp-group=""
                data-group-id={group.id}
                data-source={group.source}
                className={classNames?.group}
                style={slotStyle("group")}
              >
                <div
                  id={headingId}
                  role="presentation"
                  data-kitze-cp-group-heading=""
                  className={classNames?.groupHeading}
                  style={slotStyle("groupHeading")}
                >
                  {group.heading}
                </div>

                {group.items.map((scored) => {
                  const optionIndex = runningOptionIndex++;
                  const optionEntry = flatOptions[optionIndex]!;
                  const optionId = optionEntry.optionId;
                  const item = scored.item;
                  const isActive = optionIndex === activeIndex;
                  const isDisabled = Boolean(item.disabled);
                  const shortcutKeys = resolveItemShortcutKeys(item, {
                    platform: resolvedPlatform,
                    style: shortcutDisplayStyle,
                  });
                  const renderedIcon = renderCommandIcon(item.icon);

                  const defaultNode = (
                    <>
                      {renderedIcon !== null && (
                        <span
                          aria-hidden="true"
                          data-kitze-cp-item-icon=""
                          className={classNames?.itemIcon}
                          style={slotStyle("itemIcon")}
                        >
                          {renderedIcon}
                        </span>
                      )}

                      <span
                        data-kitze-cp-item-content=""
                        className={classNames?.itemContent}
                        style={slotStyle("itemContent")}
                      >
                        <span
                          data-kitze-cp-item-label=""
                          className={classNames?.itemLabel}
                          style={slotStyle("itemLabel")}
                        >
                          {item.label}
                        </span>
                        {item.subtitle && (
                          <span
                            data-kitze-cp-item-subtitle=""
                            className={classNames?.itemSubtitle}
                            style={slotStyle("itemSubtitle")}
                          >
                            {item.subtitle}
                          </span>
                        )}
                        {item.description && (
                          <span
                            data-kitze-cp-item-description=""
                            className={classNames?.itemDescription}
                            style={slotStyle("itemDescription")}
                          >
                            {item.description}
                          </span>
                        )}
                      </span>

                      {item.badge && (
                        <span
                          data-kitze-cp-item-badge=""
                          className={classNames?.itemBadge}
                          style={slotStyle("itemBadge")}
                        >
                          {item.badge}
                        </span>
                      )}

                      {shortcutKeys.length > 0 && (
                        <span
                          data-kitze-cp-shortcuts=""
                          className={classNames?.shortcuts}
                          style={slotStyle("shortcuts")}
                        >
                          {shortcutKeys.map((keyToken, tokenIdx) => (
                            <kbd
                              key={`${item.id}-kbd-${tokenIdx}`}
                              data-kitze-cp-kbd=""
                              className={classNames?.kbd}
                              style={slotStyle("kbd")}
                            >
                              {keyToken}
                            </kbd>
                          ))}
                        </span>
                      )}
                    </>
                  );

                  const itemStyle: React.CSSProperties | undefined = unstyled
                    ? styles?.item || styles?.itemActive || styles?.itemDisabled
                      ? {
                          ...styles?.item,
                          ...(isActive ? styles?.itemActive : undefined),
                          ...(isDisabled ? styles?.itemDisabled : undefined),
                        }
                      : undefined
                    : {
                        ...DEFAULT_STYLES.item,
                        ...(isActive ? DEFAULT_STYLES.itemActive : undefined),
                        ...(isDisabled
                          ? DEFAULT_STYLES.itemDisabled
                          : undefined),
                        ...styles?.item,
                        ...(isActive ? styles?.itemActive : undefined),
                        ...(isDisabled ? styles?.itemDisabled : undefined),
                      };

                  return (
                    <div
                      key={`${group.id}:${item.id}`}
                      ref={(node) => {
                        if (node) {
                          optionRefs.current.set(optionId, node);
                        } else {
                          optionRefs.current.delete(optionId);
                        }
                      }}
                      id={optionId}
                      role="option"
                      aria-selected={isActive}
                      aria-disabled={isDisabled || undefined}
                      data-kitze-cp-item=""
                      data-item-id={item.id}
                      data-active={isActive ? "true" : undefined}
                      data-disabled={isDisabled ? "true" : undefined}
                      className={cx(
                        classNames?.item,
                        isActive && classNames?.itemActive,
                        isDisabled && classNames?.itemDisabled,
                      )}
                      style={itemStyle}
                      onMouseEnter={() => {
                        if (!isDisabled) {
                          setActiveByIndex(optionIndex);
                        }
                      }}
                      onMouseDown={(event) => {
                        // Keep focus in the combobox input while allowing click selection
                        event.preventDefault();
                      }}
                      onClick={() => {
                        if (!isDisabled) {
                          executeItem(item);
                        }
                      }}
                    >
                      {renderItem
                        ? renderItem({
                            item,
                            group,
                            score: scored.score,
                            matchedField: scored.matchedField,
                            matchIndices: scored.matchIndices,
                            active: isActive,
                            disabled: isDisabled,
                            shortcutKeys,
                            defaultNode,
                          })
                        : defaultNode}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {isLoading && (
          <div
            role="status"
            aria-live="polite"
            data-kitze-cp-loading=""
            className={classNames?.loading}
            style={slotStyle("loading")}
          >
            {renderLoading
              ? renderLoading({ query: trimmedQuery })
              : loadingMessage}
          </div>
        )}

        {showEmpty && (
          <div
            data-kitze-cp-empty=""
            className={classNames?.empty}
            style={slotStyle("empty")}
          >
            {renderEmpty
              ? renderEmpty({
                  query: trimmedQuery,
                  minQueryLength,
                  hasAsyncSearch,
                })
              : emptyMessage}
          </div>
        )}

        {renderFooter && (
          <div
            data-kitze-cp-footer=""
            className={classNames?.footer}
            style={slotStyle("footer")}
          >
            {renderFooter({
              query,
              totalItems: flatOptions.length,
              activeItem: activeEntry?.scored.item ?? null,
              close: () => setOpenValue(false),
            })}
          </div>
        )}
      </div>
    </div>
  );

  if (isPortalMode && typeof document !== "undefined") {
    const container =
      portal instanceof HTMLElement ? portal : document.body;
    return createPortal(dialogContent, container);
  }

  return dialogContent;
}
