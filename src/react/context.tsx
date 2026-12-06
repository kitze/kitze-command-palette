import * as React from "react";

import { detectPlatform } from "../core/platform";
import type { CommandGroup, CommandPlatform } from "../core/types";

export interface CommandPaletteContextValue {
  /** Whether the command palette is currently open. */
  readonly open: boolean;
  /** Open or close the command palette. */
  setOpen: (open: boolean) => void;
  /** Open the command palette. */
  openPalette: () => void;
  /** Close the command palette. */
  closePalette: () => void;
  /** Toggle the command palette open/closed. */
  togglePalette: () => void;
  /** Current search query string. */
  readonly query: string;
  /** Update the current search query string. */
  setQuery: (query: string) => void;
  /** Resolved OS platform (`"mac" | "windows" | "linux"`). */
  readonly platform: CommandPlatform;
  /** Dynamically registered command groups contributed via `registerGroup` or `useCommandGroup`. */
  readonly registeredGroups: readonly CommandGroup[];
  /**
   * Dynamically register (or update by `group.id`) a command group.
   * Returns a cleanup function that unregisters that group registration.
   */
  registerGroup: (group: CommandGroup) => () => void;
  /** Explicitly unregister a dynamically registered group by its `id`. */
  unregisterGroup: (id: string) => void;
}

interface CommandPaletteRegistryActions {
  registerGroup: (group: CommandGroup) => () => void;
  unregisterGroup: (id: string) => void;
}

export interface CommandPaletteProviderProps {
  children: React.ReactNode;
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled. @default false */
  defaultOpen?: boolean;
  /** Callback invoked whenever open state changes. */
  onOpenChange?: (open: boolean) => void;
  /** Controlled search query value. */
  query?: string;
  /** Initial search query when uncontrolled. @default "" */
  defaultQuery?: string;
  /** Callback invoked whenever the search query changes. */
  onQueryChange?: (query: string) => void;
  /** Clear the search query when the palette closes. @default true */
  resetQueryOnClose?: boolean;
  /** Explicit OS platform override (ideal for SSR and deterministic tests). */
  platform?: CommandPlatform;
}

const CommandPaletteContext =
  React.createContext<CommandPaletteContextValue | null>(null);

const CommandPaletteRegistryActionsContext =
  React.createContext<CommandPaletteRegistryActions | null>(null);

interface StoredGroupEntry {
  readonly token: number;
  readonly group: CommandGroup;
}

/**
 * Shared provider managing command palette open state, search query, platform
 * detection, and dynamic command group registration across pages and features.
 */
export function CommandPaletteProvider({
  children,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  query: controlledQuery,
  defaultQuery = "",
  onQueryChange,
  resetQueryOnClose = true,
  platform: platformProp,
}: CommandPaletteProviderProps): React.ReactElement {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const [uncontrolledQuery, setUncontrolledQuery] =
    React.useState(defaultQuery);
  const [registeredGroups, setRegisteredGroups] = React.useState<
    readonly CommandGroup[]
  >([]);

  const open = controlledOpen ?? uncontrolledOpen;
  const query = controlledQuery ?? uncontrolledQuery;

  const resolvedPlatform = React.useMemo<CommandPlatform>(
    () => platformProp ?? detectPlatform(),
    [platformProp],
  );

  const openRef = React.useRef(open);
  openRef.current = open;

  const controlledOpenRef = React.useRef(controlledOpen);
  controlledOpenRef.current = controlledOpen;

  const controlledQueryRef = React.useRef(controlledQuery);
  controlledQueryRef.current = controlledQuery;

  const onOpenChangeRef = React.useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const onQueryChangeRef = React.useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;

  const resetQueryOnCloseRef = React.useRef(resetQueryOnClose);
  resetQueryOnCloseRef.current = resetQueryOnClose;

  const setQuery = React.useCallback((nextQuery: string) => {
    if (controlledQueryRef.current === undefined) {
      setUncontrolledQuery(nextQuery);
    }
    onQueryChangeRef.current?.(nextQuery);
  }, []);

  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (controlledOpenRef.current === undefined) {
        setUncontrolledOpen(nextOpen);
      }
      openRef.current = nextOpen;
      onOpenChangeRef.current?.(nextOpen);
      if (!nextOpen && resetQueryOnCloseRef.current) {
        setQuery("");
      }
    },
    [setQuery],
  );

  const openPalette = React.useCallback(() => {
    setOpen(true);
  }, [setOpen]);

  const closePalette = React.useCallback(() => {
    setOpen(false);
  }, [setOpen]);

  const togglePalette = React.useCallback(() => {
    setOpen(!openRef.current);
  }, [setOpen]);

  const groupMapRef = React.useRef<Map<string, StoredGroupEntry>>(new Map());
  const tokenCounterRef = React.useRef(0);

  const syncGroups = React.useCallback(() => {
    const next = Array.from(groupMapRef.current.values()).map(
      (entry) => entry.group,
    );
    setRegisteredGroups(next);
  }, []);

  const registerGroup = React.useCallback(
    (group: CommandGroup): (() => void) => {
      tokenCounterRef.current += 1;
      const token = tokenCounterRef.current;
      const normalizedGroup: CommandGroup =
        group.source === undefined ? { ...group, source: "dynamic" } : group;

      groupMapRef.current.set(group.id, { token, group: normalizedGroup });
      syncGroups();

      return () => {
        const current = groupMapRef.current.get(group.id);
        if (current && current.token === token) {
          groupMapRef.current.delete(group.id);
          syncGroups();
        }
      };
    },
    [syncGroups],
  );

  const unregisterGroup = React.useCallback(
    (id: string) => {
      if (groupMapRef.current.delete(id)) {
        syncGroups();
      }
    },
    [syncGroups],
  );

  const registryActions = React.useMemo<CommandPaletteRegistryActions>(
    () => ({ registerGroup, unregisterGroup }),
    [registerGroup, unregisterGroup],
  );

  const value = React.useMemo<CommandPaletteContextValue>(
    () => ({
      open,
      setOpen,
      openPalette,
      closePalette,
      togglePalette,
      query,
      setQuery,
      platform: resolvedPlatform,
      registeredGroups,
      registerGroup,
      unregisterGroup,
    }),
    [
      open,
      setOpen,
      openPalette,
      closePalette,
      togglePalette,
      query,
      setQuery,
      resolvedPlatform,
      registeredGroups,
      registerGroup,
      unregisterGroup,
    ],
  );

  return (
    <CommandPaletteRegistryActionsContext.Provider value={registryActions}>
      <CommandPaletteContext.Provider value={value}>
        {children}
      </CommandPaletteContext.Provider>
    </CommandPaletteRegistryActionsContext.Provider>
  );
}

/**
 * Returns the nearest `CommandPaletteContextValue` or `null` when used
 * outside `<CommandPaletteProvider>`.
 */
export function useOptionalCommandPalette(): CommandPaletteContextValue | null {
  return React.useContext(CommandPaletteContext);
}

/**
 * Accesses the command palette state (`open`, `setOpen`, `openPalette`,
 * `closePalette`, `togglePalette`, `query`, `setQuery`) and dynamic group
 * registration (`registerGroup`, `unregisterGroup`).
 *
 * Must be called inside `<CommandPaletteProvider>`.
 */
export function useCommandPalette(): CommandPaletteContextValue {
  const ctx = React.useContext(CommandPaletteContext);
  if (!ctx) {
    throw new Error(
      "useCommandPalette must be used within a <CommandPaletteProvider>.",
    );
  }
  return ctx;
}

/**
 * Declarative hook that registers a `CommandGroup` with the nearest
 * `<CommandPaletteProvider>` while mounted and unregisters it on unmount.
 * Pass `null` or `undefined` to temporarily omit the group.
 */
export function useCommandGroup(group: CommandGroup | null | undefined): void {
  const actions = React.useContext(CommandPaletteRegistryActionsContext);

  React.useEffect(() => {
    if (!actions || !group) {
      return;
    }
    return actions.registerGroup(group);
  }, [actions, group]);
}
