export type CommandPlatform = "mac" | "windows" | "linux";

export type CommandShortcutDisplayStyle = "symbols" | "text";

/**
 * Shortcut representation accepted on `CommandItem` and formatting helpers.
 * Supports combo strings (`"mod+k"`, `"alt+shift+p"`), sequences (`"g then h"`),
 * compact symbols (`"⌘K"`), or pre-split key arrays (`["mod", "k"]`).
 */
export type CommandShortcut = string | readonly string[];

export interface CommandItemBase {
  /** Unique identifier for this command item. */
  readonly id: string;
  /** Primary display label shown in the palette and matched first during search. */
  readonly label: string;
  /** Optional secondary description line shown under the label. */
  readonly description?: string;
  /** Optional compact subtitle (e.g. category, author, path, or result snippet). */
  readonly subtitle?: string;
  /** Additional search aliases matched during filtering. */
  readonly keywords?: readonly string[];
  /** Raw shortcut combo or key token array (e.g. `"mod+k"` or `["mod", "k"]`). */
  readonly shortcut?: CommandShortcut;
  /** Pre-formatted keycap tokens (e.g. `["⌘", "K"]`, directly compatible with `@kitze/hotkeys`). */
  readonly displayKeys?: readonly string[];
  /** Pre-formatted shortcut label string (e.g. `"⌘K"` or `"Ctrl+K"`). */
  readonly displayShortcut?: string;
  /** Optional destination URL or path for router-agnostic navigation via `onNavigate`. */
  readonly href?: string;
  /** Whether `href` points to an external URL (opens in a new tab if no `onNavigate` handles it). */
  readonly external?: boolean;
  /** Optional leading visual (React element, icon component, or emoji string). Framework-agnostic in `./core`. */
  readonly icon?: unknown;
  /** Optional trailing badge text (e.g. `"New"`, `"Beta"`, `"Admin"`). */
  readonly badge?: string;
  /** Disable execution and skip during keyboard navigation. */
  readonly disabled?: boolean;
  /**
   * Always include this item in filtered results with a fixed mid-tier score
   * (useful for pre-matched server/async search results so exact local actions
   * still rank higher while remote matches remain visible).
   */
  readonly forceMatch?: boolean;
  /** Optional explicit score override when `forceMatch` is enabled. */
  readonly score?: number;
  /** Keep the palette open after selecting this item. */
  readonly keepOpen?: boolean;
  /** Arbitrary consumer metadata. */
  readonly meta?: unknown;
}

export interface ExecutableCommandItem<TSelf extends CommandItemBase>
  extends CommandItemBase {
  /** Action invoked when the command is selected. Takes precedence over `href`. */
  readonly onSelect?: (item: TSelf) => void | Promise<void>;
}

export interface CommandItem<
  TMeta = Readonly<Record<string, unknown>>,
> extends CommandItemBase {
  /** Action invoked when the command is selected. Takes precedence over `href`. */
  readonly onSelect?: (item: CommandItem<TMeta>) => void | Promise<void>;
  /** Arbitrary consumer metadata. */
  readonly meta?: TMeta;
}

export interface CommandGroup<TItem extends CommandItemBase = CommandItem> {
  /** Unique identifier for the group. */
  readonly id: string;
  /** Visible section heading for the group. */
  readonly heading: string;
  /** Commands belonging to this group. */
  readonly items: readonly TItem[];
  /**
   * Optional ordering priority (higher values render earlier; defaults to `0`).
   * Groups with equal priority keep their insertion order.
   */
  readonly priority?: number;
  /** Hide the entire group from filtering and rendering. */
  readonly hidden?: boolean;
  /** Optional provenance tag (e.g. `"static"`, `"dynamic"`, `"async"`, `"hotkeys"`). */
  readonly source?: string;
}

export type CommandMatchField =
  | "label"
  | "keywords"
  | "subtitle"
  | "description"
  | "group"
  | "shortcut"
  | "forceMatch"
  | "multiField"
  | "none";

export interface ScoredCommandItem<TItem extends CommandItemBase = CommandItem> {
  readonly item: TItem;
  /** Normalized match score in `[0, 1]` where `1` is an exact label match. */
  readonly score: number;
  readonly groupId?: string;
  readonly groupHeading?: string;
  readonly matchedField: CommandMatchField;
  /** Highlight ranges `[start, end)` within `item.label` when the label matched. */
  readonly matchIndices?: readonly (readonly [number, number])[];
}

export interface FilteredCommandGroup<TItem extends CommandItemBase = CommandItem> {
  readonly id: string;
  readonly heading: string;
  readonly items: readonly ScoredCommandItem<TItem>[];
  readonly priority?: number;
  readonly source?: string;
  /** Highest item score in this group (`0` when empty). */
  readonly maxScore: number;
}

export interface CommandPaletteFilterOptions {
  /** Optional group heading context used when filtering a flat list of items. */
  readonly groupHeading?: string;
  /** Optional group ID attached to returned `ScoredCommandItem` entries. */
  readonly groupId?: string;
  /** Include disabled items in filtered results (keyboard nav still skips them). @default true */
  readonly includeDisabled?: boolean;
  /** Sort matched items by descending score when query is non-empty. @default true */
  readonly sortByScore?: boolean;
  /** Minimum exclusive score threshold required to keep an item. @default 0 */
  readonly minScore?: number;
  /** Default score assigned to items with `forceMatch: true`. @default 0.5 */
  readonly forceMatchScore?: number;
  /** Match queries case-sensitively. @default false */
  readonly caseSensitive?: boolean;
  /** Allow matching against the group heading text. @default true */
  readonly matchGroupHeading?: boolean;
}

export interface FilterCommandGroupsOptions
  extends Omit<CommandPaletteFilterOptions, "groupHeading" | "groupId"> {
  /**
   * Re-order groups by their highest matched item score when query is non-empty.
   * Defaults to `false` so local Actions/Navigation groups keep predictable order
   * relative to async search results.
   * @default false
   */
  readonly sortGroupsByScore?: boolean;
  /** Keep groups that have zero matching items. @default false */
  readonly includeEmptyGroups?: boolean;
}

/**
 * Structural shape matching `@kitze/hotkeys`'s `CommandItem` output from
 * `toCommandItems()` and `useHotkeyRegistry().getCommandItems()`.
 */
export interface HotkeysCommandLikeItem {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly category?: string;
  readonly keywords?: readonly string[];
  readonly shortcut?: string;
  readonly shortcuts?: readonly string[];
  readonly displayKeys?: readonly string[];
  readonly displaySteps?: readonly (readonly string[])[];
  readonly displayShortcut?: string;
  readonly onSelect?: () => void | Promise<void>;
  readonly disabled?: boolean;
  readonly scopes?: readonly string[];
  readonly meta?: Readonly<Record<string, unknown>>;
}

/**
 * Structural shape matching `@kitze/hotkeys`'s `HotkeyRegistryContextValue`
 * (or any custom registry exposing `getCommandItems()`).
 */
export interface HotkeysRegistryLike<TOptions = undefined> {
  readonly getCommandItems: (
    options?: TOptions,
  ) => readonly HotkeysCommandLikeItem[];
}

export interface CreateHotkeysCommandGroupOptions<TOptions = undefined> {
  /** Group ID for single-group mode or prefix for category group IDs. @default "hotkeys" */
  readonly id?: string;
  /** Group heading when `groupByCategory` is `false`. @default "Keyboard Shortcuts" */
  readonly heading?: string;
  /** Group ordering priority. */
  readonly priority?: number;
  /** Include disabled hotkey items. @default true */
  readonly includeDisabled?: boolean;
  /** Split items into one `CommandGroup` per hotkey `category`. @default false */
  readonly groupByCategory?: boolean;
  /** Preferred category order when `groupByCategory` is `true`. */
  readonly categoryOrder?: readonly string[];
  /** Fallback category heading when an item omits `category`. @default "General" */
  readonly defaultCategory?: string;
  /** Optional prefix prepended to each adapted item's `id`. */
  readonly idPrefix?: string;
  /** Options forwarded to `registry.getCommandItems(options)` when a registry is passed. */
  readonly getCommandItemsOptions?: TOptions;
  /** Optional predicate to filter source hotkey items before conversion. */
  readonly filter?: (item: HotkeysCommandLikeItem) => boolean;
  /** Optional transform hook to customize each converted `CommandItem`. */
  readonly mapItem?: (
    item: CommandItem,
    source: HotkeysCommandLikeItem,
  ) => CommandItem;
}

export interface FormatShortcutOptions {
  /** Explicit OS platform override. */
  readonly platform?: CommandPlatform;
  /** Symbol glyphs (`⌘`, `⇧`) vs text labels (`Cmd`, `Shift`). */
  readonly style?: CommandShortcutDisplayStyle;
  /** Token inserted between steps of a chord/sequence shortcut. @default "then" */
  readonly sequenceSeparator?: string;
}

/**
 * Return type accepted by `asyncSearch(query, signal)`.
 * Return grouped `CommandGroup[]` for categorized results (e.g. People, Posts)
 * or a flat `CommandItem[]` to automatically wrap them into a single async group.
 */
export type AsyncSearchResult<TItem extends CommandItemBase = CommandItem> =
  | readonly CommandGroup<TItem>[]
  | readonly TItem[];

export type AsyncSearchFn<TItem extends CommandItemBase = CommandItem> = (
  query: string,
  signal: AbortSignal,
) => Promise<AsyncSearchResult<TItem>>;
