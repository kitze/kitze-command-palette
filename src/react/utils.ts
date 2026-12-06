import * as React from "react";

import type {
  AsyncSearchResult,
  CommandGroup,
  CommandItem,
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
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  );
  return candidates.filter((el) => {
    if (el.hasAttribute("disabled") || el.getAttribute("aria-hidden") === "true") {
      return false;
    }
    if (el.hidden) {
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

function isCommandGroupLike(value: unknown): value is CommandGroup {
  return (
    typeof value === "object" &&
    value !== null &&
    "items" in value &&
    Array.isArray((value as { items?: unknown }).items) &&
    "heading" in value
  );
}

export function normalizeAsyncSearchResult(
  result: AsyncSearchResult,
  options: {
    readonly groupId: string;
    readonly heading: string;
    readonly priority?: number;
  },
): CommandGroup[] {
  if (!Array.isArray(result) || result.length === 0) {
    return [];
  }

  const markAsyncItems = (items: readonly CommandItem[]): CommandItem[] =>
    items.map((item) =>
      item.forceMatch === undefined ? { ...item, forceMatch: true } : item,
    );

  if (isCommandGroupLike(result[0])) {
    return (result as readonly CommandGroup[])
      .filter((group) => !group.hidden && group.items.length > 0)
      .map((group) => ({
        ...group,
        items: markAsyncItems(group.items),
        priority: group.priority ?? options.priority,
        source: group.source ?? "async",
      }));
  }

  const items = markAsyncItems(result as readonly CommandItem[]);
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
