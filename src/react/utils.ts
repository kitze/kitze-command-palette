import * as React from "react";

import type {
  AsyncSearchResult,
  CommandGroup,
  CommandItemBase,
} from "../core/types";

export function cx(
  ...values: readonly (string | undefined | null | false)[]
): string | undefined {
  const joined = values.filter(Boolean).join(" ").trim();
  return joined || undefined;
}

export function renderCommandIcon(icon: unknown): React.ReactNode {
  if (icon == null || typeof icon === "boolean") {
    return null;
  }
  if (
    React.isValidElement(icon) ||
    typeof icon === "string" ||
    typeof icon === "number"
  ) {
    return icon;
  }
  if (typeof icon === "function") {
    const IconComponent = icon as React.ComponentType<{
      "aria-hidden"?: boolean;
    }>;
    return React.createElement(IconComponent, { "aria-hidden": true });
  }
  if (typeof icon === "object" && "$$typeof" in icon) {
    const IconComponent = icon as React.ComponentType<{
      "aria-hidden"?: boolean;
    }>;
    return React.createElement(IconComponent, { "aria-hidden": true });
  }
  return null;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button",
  "input",
  "select",
  "textarea",
  "iframe",
  "summary",
  "[tabindex]",
  "[contenteditable]",
].join(", ");

function isElementVisibleForFocus(el: HTMLElement, stopAt: HTMLElement): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.getComputedStyle !== "function"
  ) {
    return true;
  }

  let resolvedVisibility: string | null = null;
  let current: HTMLElement | null = el;
  while (current) {
    const style = window.getComputedStyle(current);
    if (style.display === "none") {
      return false;
    }
    if (
      resolvedVisibility === null &&
      style.visibility &&
      style.visibility !== "" &&
      style.visibility !== "inherit"
    ) {
      resolvedVisibility = style.visibility;
    }
    if (current === stopAt) {
      break;
    }
    current = current.parentElement;
  }

  if (resolvedVisibility === "hidden" || resolvedVisibility === "collapse") {
    return false;
  }

  return true;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  );
  return candidates.filter((el) => {
    if (el.tabIndex < 0) {
      return false;
    }
    if (el.hasAttribute("disabled") || el.getAttribute("aria-hidden") === "true") {
      return false;
    }
    if (el.hidden) {
      return false;
    }
    try {
      if (el.matches(":disabled, input[type='hidden']")) {
        return false;
      }
    } catch {
      if (
        el.tagName === "INPUT" &&
        (el as HTMLInputElement).type.toLowerCase() === "hidden"
      ) {
        return false;
      }
    }
    if (el.closest("[hidden], [inert]")) {
      return false;
    }
    if (!isElementVisibleForFocus(el, container)) {
      return false;
    }
    return true;
  });
}

export function safeScrollIntoView(element: Element | null | undefined): void {
  if (!element) {
    return;
  }
  if (typeof element.scrollIntoView === "function") {
    element.scrollIntoView({ block: "nearest" });
  }
}

function isCommandGroupLike<TItem extends CommandItemBase>(
  value: unknown,
): value is CommandGroup<TItem> {
  return (
    typeof value === "object" &&
    value !== null &&
    "items" in value &&
    Array.isArray((value as { items?: unknown }).items) &&
    "heading" in value
  );
}

export function normalizeAsyncSearchResult<TItem extends CommandItemBase>(
  result: AsyncSearchResult<TItem>,
  options: {
    readonly groupId: string;
    readonly heading: string;
    readonly priority?: number;
  },
): CommandGroup<TItem>[] {
  if (!Array.isArray(result) || result.length === 0) {
    return [];
  }

  const markAsyncItems = (items: readonly TItem[]): TItem[] =>
    items.map((item) =>
      item.forceMatch === undefined ? { ...item, forceMatch: true } : item,
    );

  if (isCommandGroupLike<TItem>(result[0])) {
    return (result as readonly CommandGroup<TItem>[])
      .filter((group) => !group.hidden && group.items.length > 0)
      .map((group) => ({
        ...group,
        items: markAsyncItems(group.items),
        priority: group.priority ?? options.priority,
        source: group.source ?? "async",
      }));
  }

  const items = markAsyncItems(result as readonly TItem[]);
  if (items.length === 0) {
    return [];
  }

  return [
    {
      id: options.groupId,
      heading: options.heading,
      items,
      priority: options.priority,
      source: "async",
    },
  ];
}
