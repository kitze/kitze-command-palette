export type {
  AsyncSearchFn,
  AsyncSearchResult,
  CommandGroup,
  CommandItem,
  CommandItemBase,
  CommandMatchField,
  CommandPaletteFilterOptions,
  CommandPlatform,
  CommandShortcut,
  CommandShortcutDisplayStyle,
  CreateHotkeysCommandGroupOptions,
  ExecutableCommandItem,
  FilteredCommandGroup,
  FilterCommandGroupsOptions,
  FormatShortcutOptions,
  HotkeysCommandLikeItem,
  HotkeysRegistryLike,
  ScoredCommandItem,
} from "./core/types";

export { detectPlatform, isMacPlatform } from "./core/platform";
export type { NavigatorLike } from "./core/platform";

export {
  formatShortcutKeys,
  formatShortcutLabel,
  formatShortcutToken,
  isEditableElement,
  matchesShortcutEvent,
  parseShortcutStep,
  resolveItemShortcutKeys,
} from "./core/shortcut";
export type { KeyboardEventLike, ParsedShortcutStep } from "./core/shortcut";

export {
  filterCommandGroups,
  filterCommandItems,
  scoreCommandItem,
  scoreTextMatch,
} from "./core/filter";
export type { TextMatchResult } from "./core/filter";

export {
  createHotkeysCommandGroup,
  createHotkeysCommandGroups,
} from "./core/hotkeys";
