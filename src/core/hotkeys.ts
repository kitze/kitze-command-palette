import type {
  CommandGroup,
  CommandItem,
  CreateHotkeysCommandGroupOptions,
  HotkeysCommandLikeItem,
  HotkeysRegistryLike,
} from "./types";

function isHotkeysRegistry<TOptions>(
  source: readonly HotkeysCommandLikeItem[] | HotkeysRegistryLike<TOptions>,
): source is HotkeysRegistryLike<TOptions> {
  return (
    !Array.isArray(source) &&
    typeof (source as HotkeysRegistryLike<TOptions>).getCommandItems ===
      "function"
  );
}

function slugifyCategory(category: string): string {
  const slug = category
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "general";
}

function adaptHotkeyItem<TOptions>(
  sourceItem: HotkeysCommandLikeItem,
  options?: CreateHotkeysCommandGroupOptions<TOptions>,
): CommandItem {
  const id = options?.idPrefix
    ? `${options.idPrefix}${sourceItem.id}`
    : sourceItem.id;

  const shortcut = sourceItem.shortcut || sourceItem.shortcuts?.[0];
  const displayKeys =
    sourceItem.displayKeys && sourceItem.displayKeys.length > 0
      ? [...sourceItem.displayKeys]
      : undefined;

  const adapted: CommandItem = {
    id,
    label: sourceItem.label,
    description: sourceItem.description,
    keywords: sourceItem.keywords ? [...sourceItem.keywords] : undefined,
    shortcut: shortcut || undefined,
    displayKeys,
    displayShortcut: sourceItem.displayShortcut || undefined,
    disabled: sourceItem.disabled,
    onSelect: sourceItem.onSelect
      ? () => {
          sourceItem.onSelect?.();
        }
      : undefined,
    meta: sourceItem.meta,
  };

  return options?.mapItem ? options.mapItem(adapted, sourceItem) : adapted;
}

/**
 * Structural adapter converting `@kitze/hotkeys` `toCommandItems()` arrays or
 * live `useHotkeyRegistry()` objects into `CommandGroup` (or `CommandGroup[]`
 * when `groupByCategory: true`) with zero dependency on `@kitze/hotkeys`.
 */
export function createHotkeysCommandGroup<TOptions = undefined>(
  source: readonly HotkeysCommandLikeItem[] | HotkeysRegistryLike<TOptions>,
  options: CreateHotkeysCommandGroupOptions<TOptions> & {
    readonly groupByCategory: true;
  },
): CommandGroup[];
export function createHotkeysCommandGroup<TOptions = undefined>(
  source: readonly HotkeysCommandLikeItem[] | HotkeysRegistryLike<TOptions>,
  options?: CreateHotkeysCommandGroupOptions<TOptions> & {
    readonly groupByCategory?: false;
  },
): CommandGroup;
export function createHotkeysCommandGroup<TOptions = undefined>(
  source: readonly HotkeysCommandLikeItem[] | HotkeysRegistryLike<TOptions>,
  options?: CreateHotkeysCommandGroupOptions<TOptions>,
): CommandGroup | CommandGroup[] {
  const rawItems = isHotkeysRegistry(source)
    ? source.getCommandItems(options?.getCommandItemsOptions)
    : source;

  const includeDisabled = options?.includeDisabled ?? true;
  const filteredSource = rawItems.filter((item) => {
    if (!includeDisabled && item.disabled) {
      return false;
    }
    if (options?.filter && !options.filter(item)) {
      return false;
    }
    return true;
  });

  const baseId = options?.id ?? "hotkeys";

  if (options?.groupByCategory) {
    const defaultCategory = options.defaultCategory ?? "General";
    const buckets = new Map<string, CommandItem[]>();

    for (const sourceItem of filteredSource) {
      const category = sourceItem.category?.trim() || defaultCategory;
      const adapted = adaptHotkeyItem(sourceItem, options);
      const list = buckets.get(category);
      if (list) {
        list.push(adapted);
      } else {
        buckets.set(category, [adapted]);
      }
    }

    const orderedCategories: string[] = [];
    if (options.categoryOrder) {
      for (const preferred of options.categoryOrder) {
        if (buckets.has(preferred) && !orderedCategories.includes(preferred)) {
          orderedCategories.push(preferred);
        }
      }
    }
    for (const category of buckets.keys()) {
      if (!orderedCategories.includes(category)) {
        orderedCategories.push(category);
      }
    }

    const usedIds = new Set<string>();
    return orderedCategories.map((category) => {
      let groupId = `${baseId}:${slugifyCategory(category)}`;
      let suffix = 2;
      while (usedIds.has(groupId)) {
        groupId = `${baseId}:${slugifyCategory(category)}-${suffix}`;
        suffix++;
      }
      usedIds.add(groupId);

      return {
        id: groupId,
        heading: category,
        items: buckets.get(category) ?? [],
        priority: options.priority,
        source: "hotkeys",
      };
    });
  }

  return {
    id: baseId,
    heading: options?.heading ?? "Keyboard Shortcuts",
    items: filteredSource.map((item) => adaptHotkeyItem(item, options)),
    priority: options?.priority,
    source: "hotkeys",
  };
}

/**
 * Convenience wrapper around `createHotkeysCommandGroup(..., { groupByCategory: true })`
 * that always returns `CommandGroup[]` grouped by hotkey category.
 */
export function createHotkeysCommandGroups<TOptions = undefined>(
  source: readonly HotkeysCommandLikeItem[] | HotkeysRegistryLike<TOptions>,
  options?: Omit<CreateHotkeysCommandGroupOptions<TOptions>, "groupByCategory">,
): CommandGroup[] {
  return createHotkeysCommandGroup(source, {
    ...options,
    groupByCategory: true,
  });
}
