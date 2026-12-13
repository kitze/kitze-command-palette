import { describe, expect, it } from "vitest";

import {
  filterCommandGroups,
  filterCommandItems,
  scoreCommandItem,
  scoreTextMatch,
} from "../filter";
import type { CommandGroup, CommandItem } from "../types";

describe("scoreTextMatch", () => {
  it("ranks exact > prefix > word-boundary > substring > fuzzy", () => {
    const exact = scoreTextMatch("Settings", "settings");
    const prefix = scoreTextMatch("Settings Panel", "settings");
    const wordBoundary = scoreTextMatch("Open Settings", "settings");
    const substring = scoreTextMatch("Resettings", "settings");
    const fuzzy = scoreTextMatch("Site Testing Logs", "settings");

    expect(exact.score).toBe(1);
    expect(exact.score).toBeGreaterThan(prefix.score);
    expect(prefix.score).toBeGreaterThan(wordBoundary.score);
    expect(wordBoundary.score).toBeGreaterThan(substring.score);
    expect(substring.score).toBeGreaterThan(fuzzy.score);
    expect(fuzzy.score).toBeGreaterThan(0);
  });

  it("recognizes camelCase word boundaries", () => {
    const match = scoreTextMatch("CommandPalette", "palette");
    expect(match.score).toBeGreaterThanOrEqual(0.84);
    expect(match.indices).toEqual([[7, 14]]);
  });

  it("scores acronym fuzzy matches cleanly with merged indices", () => {
    const match = scoreTextMatch("Report a bug or idea", "rbi");
    expect(match.score).toBeGreaterThan(0.35);
    expect(match.indices).toBeDefined();
    expect(match.indices!.length).toBeGreaterThan(0);
  });

  it("handles multi-token queries in order and out of order", () => {
    const inOrder = scoreTextMatch("Edit User Profile", "edit prof");
    const outOfOrder = scoreTextMatch("Edit User Profile", "prof edit");
    expect(inOrder.score).toBeGreaterThan(0.75);
    expect(outOfOrder.score).toBeGreaterThan(0.65);
    expect(inOrder.score).toBeGreaterThan(outOfOrder.score);
  });

  it("supports caseSensitive mode", () => {
    expect(
      scoreTextMatch("Settings", "settings", { caseSensitive: true }).score,
    ).toBe(0);
    expect(
      scoreTextMatch("Settings", "Settings", { caseSensitive: true }).score,
    ).toBe(1);
  });
});

describe("filterCommandItems", () => {
  const sampleItems: CommandItem[] = [
    {
      id: "dashboard",
      label: "Dashboard",
      description: "View workspace metrics",
      keywords: ["home", "overview"],
      shortcut: "alt+d",
    },
    {
      id: "theme",
      label: "Switch to Dark Mode",
      subtitle: "Appearance",
      keywords: ["theme", "night", "light"],
      shortcut: "alt+x",
    },
    {
      id: "bug",
      label: "Report a bug or idea",
      description: "Send feedback to the team",
      keywords: ["issue", "feedback"],
    },
    {
      id: "admin",
      label: "Admin Panel",
      disabled: true,
    },
  ];

  it("returns all items in original order for empty or whitespace queries", () => {
    const results = filterCommandItems(sampleItems, "   ");
    expect(results.map((r) => r.item.id)).toEqual([
      "dashboard",
      "theme",
      "bug",
      "admin",
    ]);
    expect(results.every((r) => r.score === 1 && r.matchedField === "none")).toBe(
      true,
    );
  });

  it("matches label, keywords, subtitle, description, group heading, and shortcut", () => {
    expect(filterCommandItems(sampleItems, "night")[0]?.item.id).toBe("theme");
    expect(filterCommandItems(sampleItems, "night")[0]?.matchedField).toBe(
      "keywords",
    );

    expect(filterCommandItems(sampleItems, "Appearance")[0]?.item.id).toBe(
      "theme",
    );
    expect(filterCommandItems(sampleItems, "Appearance")[0]?.matchedField).toBe(
      "subtitle",
    );

    expect(filterCommandItems(sampleItems, "metrics")[0]?.item.id).toBe(
      "dashboard",
    );
    expect(filterCommandItems(sampleItems, "metrics")[0]?.matchedField).toBe(
      "description",
    );

    expect(filterCommandItems(sampleItems, "alt+x")[0]?.item.id).toBe("theme");
    expect(filterCommandItems(sampleItems, "alt+x")[0]?.matchedField).toBe(
      "shortcut",
    );

    const byGroup = filterCommandItems(sampleItems, "Workspace", {
      groupHeading: "Workspace",
    });
    expect(byGroup.length).toBe(sampleItems.length);
    expect(byGroup.some((r) => r.matchedField === "group")).toBe(true);
  });

  it("supports cross-field multi-token queries", () => {
    const results = filterCommandItems(sampleItems, "workspace overview", {
      groupHeading: "Workspace",
    });
    expect(results.map((r) => r.item.id)).toEqual(["dashboard"]);
    expect(results[0]?.matchedField).toBe("multiField");
  });

  it("ranks real local matches above forceMatch server results while keeping forceMatch visible", () => {
    const items: CommandItem[] = [
      {
        id: "post-1",
        label: "Small typo fix in docs",
        subtitle: "Posts",
        forceMatch: true,
      },
      {
        id: "bug",
        label: "Report a bug or idea",
      },
      {
        id: "signout",
        label: "Sign Out",
      },
    ];

    const bugResults = filterCommandItems(items, "bug");
    expect(bugResults.map((r) => r.item.id)).toEqual(["bug", "post-1"]);
    expect(bugResults[0]!.score).toBeGreaterThan(bugResults[1]!.score);
    expect(bugResults[1]!.score).toBe(0.5);

    // Non-matching query still keeps forceMatch results visible
    const zzzResults = filterCommandItems(items, "zzz");
    expect(zzzResults.map((r) => r.item.id)).toEqual(["post-1"]);
  });

  it("preserves disabled items by default and excludes them when includeDisabled is false", () => {
    const withDisabled = filterCommandItems(sampleItems, "admin");
    expect(withDisabled.map((r) => r.item.id)).toEqual(["admin"]);

    const withoutDisabled = filterCommandItems(sampleItems, "admin", {
      includeDisabled: false,
    });
    expect(withoutDisabled).toEqual([]);
  });

  it("respects minScore, sortByScore, and matchGroupHeading options", () => {
    const highThreshold = filterCommandItems(sampleItems, "rbi", {
      minScore: 0.9,
    });
    expect(highThreshold).toEqual([]);

    const noGroupMatch = scoreCommandItem(sampleItems[0]!, "Workspace", {
      groupHeading: "Workspace",
      matchGroupHeading: false,
    });
    // Still matches description "View workspace metrics"
    expect(noGroupMatch?.matchedField).toBe("description");

    const unsorted = filterCommandItems(
      [
        { id: "a", label: "Open Settings" },
        { id: "b", label: "Settings" },
      ],
      "settings",
      { sortByScore: false },
    );
    expect(unsorted.map((r) => r.item.id)).toEqual(["a", "b"]);
  });
});

describe("filterCommandGroups", () => {
  const groups: CommandGroup[] = [
    {
      id: "actions",
      heading: "Actions",
      items: [
        { id: "report-bug", label: "Report a bug or idea" },
        { id: "settings", label: "Settings" },
      ],
    },
    {
      id: "hidden-group",
      heading: "Hidden",
      hidden: true,
      items: [{ id: "secret", label: "Report secret" }],
    },
    {
      id: "nav",
      heading: "Navigation",
      items: [{ id: "home", label: "Home" }],
    },
    {
      id: "posts",
      heading: "Posts",
      source: "async",
      items: [
        {
          id: "post-1",
          label: "Bug report thread",
          forceMatch: true,
        },
      ],
    },
  ];

  it("filters out hidden and empty groups while preserving declared group order", () => {
    const result = filterCommandGroups(groups, "bug");
    expect(result.map((g) => g.id)).toEqual(["actions", "posts"]);
    expect(result[0]?.items.map((i) => i.item.id)).toEqual(["report-bug"]);
    expect(result[1]?.items.map((i) => i.item.id)).toEqual(["post-1"]);
  });

  it("respects group priority descending and optionally sortGroupsByScore", () => {
    const prioritized: CommandGroup[] = [
      {
        id: "low",
        heading: "Low",
        priority: 0,
        items: [{ id: "exact", label: "Home" }],
      },
      {
        id: "high",
        heading: "High",
        priority: 10,
        items: [{ id: "sub", label: "Go Home Page" }],
      },
    ];

    const byPriority = filterCommandGroups(prioritized, "home");
    expect(byPriority.map((g) => g.id)).toEqual(["high", "low"]);

    const equalPriority: CommandGroup[] = [
      {
        id: "first",
        heading: "First",
        items: [{ id: "sub", label: "Go Home Page" }],
      },
      {
        id: "second",
        heading: "Second",
        items: [{ id: "exact", label: "Home" }],
      },
    ];

    expect(
      filterCommandGroups(equalPriority, "home", { sortGroupsByScore: false }).map(
        (g) => g.id,
      ),
    ).toEqual(["first", "second"]);

    expect(
      filterCommandGroups(equalPriority, "home", { sortGroupsByScore: true }).map(
        (g) => g.id,
      ),
    ).toEqual(["second", "first"]);
  });

  it("keeps empty groups when includeEmptyGroups is true", () => {
    const result = filterCommandGroups(groups, "nonexistent-xyz", {
      includeEmptyGroups: true,
    });
    expect(result.map((g) => g.id)).toEqual(["actions", "nav", "posts"]);
    expect(result[0]?.items).toEqual([]);
    expect(result[0]?.maxScore).toBe(0);
  });
});

describe("Unicode case mapping, fuzzy alignment performance, and generic metadata", () => {
  it("maps highlight indices back to valid UTF-16 offsets when toLowerCase changes string length", () => {
    const assertBounds = (
      text: string,
      indices: readonly (readonly [number, number])[] | undefined,
    ) => {
      expect(indices).toBeDefined();
      for (const [start, end] of indices!) {
        expect(start).toBeGreaterThanOrEqual(0);
        expect(start).toBeLessThan(end);
        expect(end).toBeLessThanOrEqual(text.length);
      }
    };

    const dottedSub = scoreTextMatch("İx", "x");
    expect(dottedSub.indices).toEqual([[1, 2]]);
    assertBounds("İx", dottedSub.indices);

    const dottedPrefix = scoreTextMatch("İx", "i");
    expect(dottedPrefix.indices).toEqual([[0, 1]]);
    assertBounds("İx", dottedPrefix.indices);

    const dottedWord = scoreTextMatch("İ x", "x");
    expect(dottedWord.score).toBeGreaterThanOrEqual(0.84);
    expect(dottedWord.indices).toEqual([[2, 3]]);
    assertBounds("İ x", dottedWord.indices);

    const dottedFuzzy = scoreTextMatch("İ alpha beta", "ab");
    expect(dottedFuzzy.score).toBeGreaterThan(0);
    assertBounds("İ alpha beta", dottedFuzzy.indices);
    expect(dottedFuzzy.indices).toEqual([
      [2, 3],
      [8, 9],
    ]);

    const combining = scoreTextMatch("e\u0301clair İx", "x");
    expect(combining.indices).toEqual([[9, 10]]);
    assertBounds("e\u0301clair İx", combining.indices);

    const supplementary = scoreTextMatch("İ😀 Settings", "settings");
    expect(supplementary.indices).toEqual([[4, 12]]);
    assertBounds("İ😀 Settings", supplementary.indices);
  });

  it("computes identical fuzzy scores across long gaps efficiently in O(m*n)", () => {
    const text =
      "alpha " + "x".repeat(30) + " beta " + "y".repeat(30) + " gamma delta";
    const match = scoreTextMatch(text, "abgd");
    expect(match.score).toBeGreaterThan(0.15);
    expect(match.indices).toBeDefined();
    expect(match.indices![0]).toEqual([0, 1]);

    // Realistic large collection with long descriptions should filter swiftly
    const items: CommandItem[] = Array.from({ length: 400 }, (_, i) => ({
      id: `cmd-${i}`,
      label: `Workspace Command Number ${i}`,
      description:
        "Configure deployment pipeline notifications and audit logs for workspace ".repeat(
          4,
        ) + i,
    }));

    const start = performance.now();
    const results = filterCommandItems(items, "cdpnalfw");
    const elapsed = performance.now() - start;
    expect(results.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(1500);
  });

  it("preserves specialized CommandItem<TMeta> types through filter helpers under strict TypeScript", () => {
    type DocumentItem = CommandItem<{ readonly documentId: string }>;

    const selectedIds: string[] = [];
    const item: DocumentItem = {
      id: "open",
      label: "Open Document",
      meta: { documentId: "doc-123" },
      onSelect: (entry) => {
        if (entry.meta) {
          selectedIds.push(entry.meta.documentId.toUpperCase());
        }
      },
    };

    const scored = scoreCommandItem(item, "open");
    expect(scored?.item.meta?.documentId).toBe("doc-123");

    const filteredItems = filterCommandItems([item], "open");
    expect(filteredItems[0]?.item.meta?.documentId).toBe("doc-123");
    filteredItems[0]?.item.onSelect?.(filteredItems[0].item);
    expect(selectedIds).toEqual(["DOC-123"]);

    const group: CommandGroup<DocumentItem> = {
      id: "docs",
      heading: "Documents",
      items: [item],
    };
    const filteredGroups = filterCommandGroups([group], "open");
    expect(filteredGroups[0]?.items[0]?.item.meta?.documentId).toBe("doc-123");
  });
});
