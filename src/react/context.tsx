import * as React from "react";

import { detectPlatform } from "../core/platform";
import type {
  CommandGroup,
  CommandItem,
  CommandItemBase,
  CommandPlatform,
  ExecutableCommandItem,
} from "../core/types";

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
  registerGroup: <TItem extends ExecutableCommandItem<TItem> = CommandItem>(
    group: CommandGroup<TItem>,
  ) => () => void;
  /** Explicitly unregister a dynamically registered group by its `id`. */
  unregisterGroup: (id: string) => void;
}

export interface ManagedGroupRegistration {
  readonly update: (group: CommandGroup) => void;
  readonly unregister: () => void;
}

export interface CommandPaletteRegistryActions {
  registerGroup: <TItem extends ExecutableCommandItem<TItem> = CommandItem>(
    group: CommandGroup<TItem>,
  ) => () => void;
  registerManagedGroup: (group: CommandGroup) => ManagedGroupRegistration;
  unregisterGroup: (id: string) => void;
  setResetQueryOnCloseOverride: (value: boolean | undefined) => void;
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function areStringArraysEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function areShortcutsEqual(
  a: CommandItemBase["shortcut"],
  b: CommandItemBase["shortcut"],
): boolean {
  if (a === b) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return areStringArraysEqual(a, b);
  }
  return false;
}

function areMetaValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (isPlainRecord(a) && isPlainRecord(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) {
      return false;
    }
    for (const key of keysA) {
      if (!Object.hasOwn(b, key) || !Object.is(a[key], b[key])) {
        return false;
      }
    }
    return true;
  }
  return false;
}

function areCommandItemsVisuallyEqual(
  a: CommandItem,
  b: CommandItem,
): boolean {
  if (a === b) {
    return true;
  }
  return (
    a.id === b.id &&
    a.label === b.label &&
    a.description === b.description &&
    a.subtitle === b.subtitle &&
    areStringArraysEqual(a.keywords, b.keywords) &&
    areShortcutsEqual(a.shortcut, b.shortcut) &&
    areStringArraysEqual(a.displayKeys, b.displayKeys) &&
    a.displayShortcut === b.displayShortcut &&
    a.href === b.href &&
    a.external === b.external &&
    Object.is(a.icon, b.icon) &&
    a.badge === b.badge &&
    a.disabled === b.disabled &&
    a.forceMatch === b.forceMatch &&
    a.score === b.score &&
    a.keepOpen === b.keepOpen &&
    Boolean(a.onSelect) === Boolean(b.onSelect) &&
    areMetaValuesEqual(a.meta, b.meta)
  );
}

function areCommandGroupsVisuallyEqual(
  a: CommandGroup,
  b: CommandGroup,
): boolean {
  if (a === b) {
    return true;
  }
  if (
    a.id !== b.id ||
    a.heading !== b.heading ||
    a.priority !== b.priority ||
    a.hidden !== b.hidden ||
    a.source !== b.source ||
    a.items.length !== b.items.length
  ) {
    return false;
  }
  for (let i = 0; i < a.items.length; i++) {
    if (!areCommandItemsVisuallyEqual(a.items[i]!, b.items[i]!)) {
      return false;
    }
  }
  return true;
}

function toCommandItem<TItem extends ExecutableCommandItem<TItem>>(
  item: TItem,
): CommandItem {
  const { onSelect, meta, ...rest } = item;
  return {
    ...rest,
    meta: isPlainRecord(meta) ? meta : undefined,
    onSelect: onSelect ? () => onSelect(item) : undefined,
  };
}

function toCommandGroup<TItem extends ExecutableCommandItem<TItem>>(
  group: CommandGroup<TItem>,
): CommandGroup {
  return {
    ...group,
    items: group.items.map((item) => toCommandItem(item)),
  };
}

function normalizeDynamicGroup(group: CommandGroup): CommandGroup {
  return group.source === undefined ? { ...group, source: "dynamic" } : group;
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
  const [detectedPlatform, setDetectedPlatform] =
    React.useState<CommandPlatform>("linux");

  React.useEffect(() => {
    if (platformProp !== undefined) {
      return;
    }
    const next = detectPlatform();
    setDetectedPlatform((prev) => (prev === next ? prev : next));
  }, [platformProp]);

  const open = controlledOpen ?? uncontrolledOpen;
  const query = controlledQuery ?? uncontrolledQuery;
  const resolvedPlatform: CommandPlatform = platformProp ?? detectedPlatform;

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

  const paletteResetOverrideRef = React.useRef<boolean | undefined>(undefined);

  const setQuery = React.useCallback((nextQuery: string) => {
    if (controlledQueryRef.current === undefined) {
      setUncontrolledQuery(nextQuery);
    }
    onQueryChangeRef.current?.(nextQuery);
  }, []);

  const setOpen = React.useCallback((nextOpen: boolean) => {
    if (controlledOpenRef.current === undefined) {
      openRef.current = nextOpen;
      setUncontrolledOpen(nextOpen);
    }
    onOpenChangeRef.current?.(nextOpen);
  }, []);

  const prevOpenRef = React.useRef(open);
  React.useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (wasOpen && !open) {
      const shouldReset =
        paletteResetOverrideRef.current ?? resetQueryOnCloseRef.current;
      if (shouldReset) {
        setQuery("");
      }
    }
  }, [open, setQuery]);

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

  const registerManagedGroup = React.useCallback(
    (initialGroup: CommandGroup): ManagedGroupRegistration => {
      tokenCounterRef.current += 1;
      const token = tokenCounterRef.current;
      const groupId = initialGroup.id;
      const normalizedInitial = normalizeDynamicGroup(initialGroup);

      groupMapRef.current.set(groupId, { token, group: normalizedInitial });
      syncGroups();

      return {
        update: (nextGroup: CommandGroup) => {
          const current = groupMapRef.current.get(groupId);
          if (!current || current.token !== token) {
            return;
          }
          const normalizedNext = normalizeDynamicGroup(nextGroup);
          if (areCommandGroupsVisuallyEqual(current.group, normalizedNext)) {
            groupMapRef.current.set(groupId, { token, group: normalizedNext });
            return;
          }
          groupMapRef.current.set(groupId, { token, group: normalizedNext });
          syncGroups();
        },
        unregister: () => {
          const current = groupMapRef.current.get(groupId);
          if (current && current.token === token) {
            groupMapRef.current.delete(groupId);
            syncGroups();
          }
        },
      };
    },
    [syncGroups],
  );

  const registerGroup = React.useCallback(
    <TItem extends ExecutableCommandItem<TItem> = CommandItem>(
      group: CommandGroup<TItem>,
    ): (() => void) => {
      const registration = registerManagedGroup(toCommandGroup(group));
      return registration.unregister;
    },
    [registerManagedGroup],
  );

  const unregisterGroup = React.useCallback(
    (id: string) => {
      if (groupMapRef.current.delete(id)) {
        syncGroups();
      }
    },
    [syncGroups],
  );

  const setResetQueryOnCloseOverride = React.useCallback(
    (value: boolean | undefined) => {
      paletteResetOverrideRef.current = value;
    },
    [],
  );

  const registryActions = React.useMemo<CommandPaletteRegistryActions>(
    () => ({
      registerGroup,
      registerManagedGroup,
      unregisterGroup,
      setResetQueryOnCloseOverride,
    }),
    [
      registerGroup,
      registerManagedGroup,
      unregisterGroup,
      setResetQueryOnCloseOverride,
    ],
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
 * Internal hook for `CommandPalette` to coordinate provider behavior.
 */
export function useCommandPaletteRegistryActions(): CommandPaletteRegistryActions | null {
  return React.useContext(CommandPaletteRegistryActionsContext);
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

function wrapGroupWithLatestCallbacks<TItem extends ExecutableCommandItem<TItem>>(
  group: CommandGroup<TItem>,
  latestGroupRef: React.RefObject<CommandGroup<TItem> | null | undefined>,
): CommandGroup {
  return {
    ...group,
    items: group.items.map((item, itemIndex) => {
      const { onSelect, meta, ...rest } = item;
      return {
        ...rest,
        meta: isPlainRecord(meta) ? meta : undefined,
        onSelect: onSelect
          ? () => {
              const latestGroup = latestGroupRef.current;
              const byIndex = latestGroup?.items[itemIndex];
              const latestItem =
                byIndex && byIndex.id === item.id
                  ? byIndex
                  : latestGroup?.items.find((entry) => entry.id === item.id) ??
                    item;
              return latestItem.onSelect?.(latestItem);
            }
          : undefined,
      };
    }),
  };
}

/**
 * Declarative hook that registers a `CommandGroup` with the nearest
 * `<CommandPaletteProvider>` while mounted and unregisters it on unmount.
 * Pass `null` or `undefined` to temporarily omit the group, or pass a factory
 * function with an explicit dependency list.
 */
export function useCommandGroup<
  TItem extends ExecutableCommandItem<TItem> = CommandItem,
>(group: CommandGroup<TItem> | null | undefined): void;
export function useCommandGroup<
  TItem extends ExecutableCommandItem<TItem> = CommandItem,
>(
  factory: () => CommandGroup<TItem> | null | undefined,
  deps: React.DependencyList,
): void;
export function useCommandGroup<
  TItem extends ExecutableCommandItem<TItem> = CommandItem,
>(
  groupOrFactory:
    | CommandGroup<TItem>
    | null
    | undefined
    | (() => CommandGroup<TItem> | null | undefined),
  deps?: React.DependencyList,
): void {
  const actions = React.useContext(CommandPaletteRegistryActionsContext);

  const factoryMemoRef = React.useRef<{
    deps: readonly unknown[];
    value: CommandGroup<TItem> | null | undefined;
  } | null>(null);

  let resolvedGroup: CommandGroup<TItem> | null | undefined;
  if (typeof groupOrFactory === "function") {
    const nextDeps = deps ?? [];
    const prev = factoryMemoRef.current;
    const sameDeps =
      prev !== null &&
      prev.deps.length === nextDeps.length &&
      prev.deps.every((dep, idx) => Object.is(dep, nextDeps[idx]));
    if (sameDeps) {
      resolvedGroup = prev.value;
    } else {
      resolvedGroup = groupOrFactory();
      factoryMemoRef.current = {
        deps: [...nextDeps],
        value: resolvedGroup,
      };
    }
  } else {
    factoryMemoRef.current = null;
    resolvedGroup = groupOrFactory;
  }

  const latestGroupRef = React.useRef<CommandGroup<TItem> | null | undefined>(
    resolvedGroup,
  );
  latestGroupRef.current = resolvedGroup;

  const registrationRef = React.useRef<ManagedGroupRegistration | null>(null);
  const groupId = resolvedGroup?.id ?? null;

  // Register / unregister strictly on mount, unmount, actions change, or group ID change
  React.useEffect(() => {
    if (!actions || groupId === null || !latestGroupRef.current) {
      registrationRef.current = null;
      return;
    }

    const wrapped = wrapGroupWithLatestCallbacks(
      latestGroupRef.current,
      latestGroupRef,
    );
    const registration = actions.registerManagedGroup(wrapped);
    registrationRef.current = registration;

    return () => {
      registration.unregister();
      if (registrationRef.current === registration) {
        registrationRef.current = null;
      }
    };
  }, [actions, groupId]);

  // Sync content updates in place without re-registering or altering insertion order
  React.useEffect(() => {
    if (!registrationRef.current || !resolvedGroup) {
      return;
    }
    const wrapped = wrapGroupWithLatestCallbacks(resolvedGroup, latestGroupRef);
    registrationRef.current.update(wrapped);
  }, [resolvedGroup]);
}
