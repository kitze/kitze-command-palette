import type {
  CommandGroup,
  CommandItemBase,
  CommandMatchField,
  CommandPaletteFilterOptions,
  FilteredCommandGroup,
  FilterCommandGroupsOptions,
  ScoredCommandItem,
} from "./types";

export interface TextMatchResult {
  readonly score: number;
  readonly indices?: readonly (readonly [number, number])[];
}

const WORD_SEPARATOR_REGEX = /[\s\-_/.:()[\]{}]/;

function isWordBoundary(originalText: string, index: number): boolean {
  if (index <= 0) {
    return true;
  }
  const prev = originalText[index - 1]!;
  const curr = originalText[index]!;
  if (WORD_SEPARATOR_REGEX.test(prev)) {
    return true;
  }
  // camelCase boundary: lowercase followed by uppercase
  if (
    prev >= "a" &&
    prev <= "z" &&
    curr >= "A" &&
    curr <= "Z"
  ) {
    return true;
  }
  return false;
}

function mergeIndices(
  positions: readonly number[],
): (readonly [number, number])[] {
  if (positions.length === 0) {
    return [];
  }
  const sorted = [...positions].sort((a, b) => a - b);
  const ranges: [number, number][] = [];
  let start = sorted[0]!;
  let end = start + 1;

  for (let i = 1; i < sorted.length; i++) {
    const pos = sorted[i]!;
    if (pos === end) {
      end = pos + 1;
    } else if (pos > end) {
      ranges.push([start, end]);
      start = pos;
      end = pos + 1;
    }
  }
  ranges.push([start, end]);
  return ranges;
}

interface NormalizedText {
  readonly target: string;
  readonly origStart: Int32Array | null;
  readonly origEnd: Int32Array | null;
}

function normalizeTargetText(
  text: string,
  caseSensitive: boolean,
): NormalizedText {
  if (caseSensitive) {
    return { target: text, origStart: null, origEnd: null };
  }
  const lower = text.toLowerCase();
  if (lower.length === text.length) {
    return { target: lower, origStart: null, origEnd: null };
  }

  let target = "";
  const starts: number[] = [];
  const ends: number[] = [];

  for (let i = 0; i < text.length; ) {
    const codePoint = text.codePointAt(i)!;
    const step = codePoint > 0xffff ? 2 : 1;
    const chunk = text.slice(i, i + step);
    const lowered = chunk.toLowerCase();
    target += lowered;
    if (lowered.length === step) {
      for (let k = 0; k < step; k++) {
        starts.push(i + k);
        ends.push(i + k + 1);
      }
    } else {
      for (let k = 0; k < lowered.length; k++) {
        starts.push(i);
        ends.push(i + step);
      }
    }
    i += step;
  }

  return {
    target,
    origStart: Int32Array.from(starts),
    origEnd: Int32Array.from(ends),
  };
}

function isWordBoundaryAtTarget(
  originalText: string,
  targetIndex: number,
  origStart: Int32Array | null,
): boolean {
  if (targetIndex <= 0) {
    return true;
  }
  if (!origStart) {
    return isWordBoundary(originalText, targetIndex);
  }
  const origIndex = origStart[targetIndex]!;
  if (origIndex === origStart[targetIndex - 1]!) {
    return false;
  }
  return isWordBoundary(originalText, origIndex);
}

function mapTargetRange(
  tStart: number,
  tEnd: number,
  normalized: NormalizedText,
  originalLength: number,
): readonly [number, number] {
  if (!normalized.origStart || !normalized.origEnd) {
    return [tStart, tEnd];
  }
  const oStart = Math.max(
    0,
    Math.min(originalLength, normalized.origStart[tStart] ?? 0),
  );
  const oEnd = Math.max(
    oStart,
    Math.min(originalLength, normalized.origEnd[tEnd - 1] ?? originalLength),
  );
  return [oStart, oEnd];
}

function mapTargetPositionsToRanges(
  positions: readonly number[],
  normalized: NormalizedText,
): (readonly [number, number])[] {
  if (positions.length === 0) {
    return [];
  }
  if (!normalized.origStart || !normalized.origEnd) {
    return mergeIndices(positions);
  }
  const rawRanges: [number, number][] = [];
  for (const pos of positions) {
    const start = normalized.origStart[pos]!;
    const end = normalized.origEnd[pos]!;
    if (start < end) {
      rawRanges.push([start, end]);
    }
  }
  rawRanges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const [start, end] of rawRanges) {
    const last = merged[merged.length - 1];
    if (!last || start > last[1]) {
      merged.push([start, end]);
    } else if (end > last[1]) {
      last[1] = end;
    }
  }
  return merged;
}

function findWordBoundaryMatch(
  originalText: string,
  normalized: NormalizedText,
  needle: string,
): number {
  const target = normalized.target;
  let startIndex = 0;
  while (startIndex <= target.length - needle.length) {
    const idx = target.indexOf(needle, startIndex);
    if (idx === -1) {
      return -1;
    }
    if (isWordBoundaryAtTarget(originalText, idx, normalized.origStart)) {
      return idx;
    }
    startIndex = idx + 1;
  }
  return -1;
}

function fuzzySubsequenceMatch(
  originalText: string,
  normalized: NormalizedText,
  needle: string,
): TextMatchResult {
  const target = normalized.target;
  const nLen = needle.length;
  const tLen = target.length;
  if (nLen === 0 || nLen > tLen) {
    return { score: 0 };
  }

  // Quick existence check before computing best alignment
  let checkIdx = 0;
  for (let i = 0; i < tLen && checkIdx < nLen; i++) {
    if (target[i] === needle[checkIdx]) {
      checkIdx++;
    }
  }
  if (checkIdx < nLen) {
    return { score: 0 };
  }

  // O(m * n) dynamic programming exploiting the capped gap penalty (gap >= 10 -> 3.5).
  const NEG_INF = -1e9;
  const GAP_PENALTY = 0.35;
  const MAX_GAP_PENALTY = 3.5;
  const SATURATED_GAP = 10;

  const prevRow = new Float64Array(tLen).fill(NEG_INF);
  const currRow = new Float64Array(tLen).fill(NEG_INF);
  const parent = new Int32Array(nLen * tLen).fill(-1);
  const boundaryFlags = new Uint8Array(tLen);
  for (let j = 0; j < tLen; j++) {
    if (isWordBoundaryAtTarget(originalText, j, normalized.origStart)) {
      boundaryFlags[j] = 1;
    }
  }

  // Base row i = 0
  for (let j = 0; j < tLen; j++) {
    if (target[j] === needle[0]) {
      let s = 1;
      if (j === 0) {
        s += 6;
      } else if (boundaryFlags[j]) {
        s += 4;
      }
      // Small penalty for starting later in the string
      s -= j * 0.08;
      prevRow[j] = s;
    }
  }

  for (let i = 1; i < nLen; i++) {
    currRow.fill(NEG_INF);
    const rowOffset = i * tLen;
    let saturatedBest = NEG_INF;
    let saturatedBestK = -1;

    for (let j = i; j < tLen; j++) {
      const newlySaturatedK = j - SATURATED_GAP - 1;
      if (newlySaturatedK >= i - 1) {
        const satScore = prevRow[newlySaturatedK]!;
        if (satScore > NEG_INF / 2 && satScore > saturatedBest) {
          saturatedBest = satScore;
          saturatedBestK = newlySaturatedK;
        }
      }

      if (target[j] === needle[i]) {
        const boundaryBonus = boundaryFlags[j] ? 3.5 : 0;
        let best = NEG_INF;
        let bestK = -1;

        if (saturatedBestK !== -1) {
          best = saturatedBest + 1 - MAX_GAP_PENALTY + boundaryBonus;
          bestK = saturatedBestK;
        }

        const windowStart = Math.max(i - 1, j - SATURATED_GAP);
        for (let k = windowStart; k < j; k++) {
          const prevScore = prevRow[k]!;
          if (prevScore <= NEG_INF / 2) {
            continue;
          }
          const gap = j - k - 1;
          let candidate = prevScore + 1;
          if (gap === 0) {
            candidate += 5; // consecutive bonus
          } else {
            candidate -= Math.min(gap * GAP_PENALTY, MAX_GAP_PENALTY);
          }
          candidate += boundaryBonus;
          if (candidate > best) {
            best = candidate;
            bestK = k;
          }
        }

        currRow[j] = best;
        parent[rowOffset + j] = bestK;
      }
    }

    prevRow.set(currRow);
  }

  let bestEndScore = NEG_INF;
  let bestEndIdx = -1;
  for (let j = nLen - 1; j < tLen; j++) {
    if (prevRow[j]! > bestEndScore) {
      bestEndScore = prevRow[j]!;
      bestEndIdx = j;
    }
  }

  if (bestEndIdx === -1 || bestEndScore <= NEG_INF / 2) {
    return { score: 0 };
  }

  // Reconstruct matched positions
  const positions = new Array<number>(nLen);
  let cursor = bestEndIdx;
  for (let i = nLen - 1; i >= 0; i--) {
    positions[i] = cursor;
    cursor = parent[i * tLen + cursor]!;
  }

  // Compute normalized fuzzy score in [0.15, 0.68]
  let consecutiveCount = 0;
  let boundaryCount = 0;
  for (let i = 0; i < positions.length; i++) {
    const pos = positions[i]!;
    if (boundaryFlags[pos]) {
      boundaryCount++;
    }
    if (i > 0 && pos === positions[i - 1]! + 1) {
      consecutiveCount++;
    }
  }

  const span = positions[positions.length - 1]! - positions[0]! + 1;
  const density = nLen / span; // 1.0 when contiguous, smaller when spread out
  const coverage = nLen / tLen;
  const boundaryRatio = boundaryCount / nLen;
  const consecutiveRatio = nLen > 1 ? consecutiveCount / (nLen - 1) : 0;

  const rawNormalized =
    0.18 +
    density * 0.2 +
    boundaryRatio * 0.16 +
    consecutiveRatio * 0.08 +
    coverage * 0.06;

  const clamped = Math.max(0.15, Math.min(0.68, rawNormalized));
  return {
    score: Number(clamped.toFixed(4)),
    indices: mapTargetPositionsToRanges(positions, normalized),
  };
}

function scoreSingleToken(
  originalText: string,
  normalized: NormalizedText,
  needle: string,
): TextMatchResult {
  const target = normalized.target;
  if (!needle) {
    return { score: 1 };
  }
  if (!target) {
    return { score: 0 };
  }

  // 1. Exact match
  if (target === needle) {
    return { score: 1, indices: [[0, originalText.length]] };
  }

  const compactness = needle.length / target.length;

  // 2. Prefix match (0.92 - 0.98)
  if (target.startsWith(needle)) {
    const score = 0.92 + compactness * 0.06;
    return {
      score: Number(Math.min(0.98, score).toFixed(4)),
      indices: [mapTargetRange(0, needle.length, normalized, originalText.length)],
    };
  }

  // 3. Word-boundary prefix match (0.84 - 0.91)
  const wordIdx = findWordBoundaryMatch(originalText, normalized, needle);
  if (wordIdx !== -1) {
    const positionBonus = (1 - wordIdx / target.length) * 0.04;
    const score = 0.84 + compactness * 0.03 + positionBonus;
    return {
      score: Number(Math.min(0.91, score).toFixed(4)),
      indices: [
        mapTargetRange(
          wordIdx,
          wordIdx + needle.length,
          normalized,
          originalText.length,
        ),
      ],
    };
  }

  // 4. Contiguous substring match (0.72 - 0.83)
  const subIdx = target.indexOf(needle);
  if (subIdx !== -1) {
    const positionBonus = (1 - subIdx / target.length) * 0.05;
    const score = 0.72 + compactness * 0.06 + positionBonus;
    return {
      score: Number(Math.min(0.83, score).toFixed(4)),
      indices: [
        mapTargetRange(
          subIdx,
          subIdx + needle.length,
          normalized,
          originalText.length,
        ),
      ],
    };
  }

  // 5. Fuzzy subsequence match (0.15 - 0.68)
  return fuzzySubsequenceMatch(originalText, normalized, needle);
}

/**
 * Scores how well `query` matches `text` in `[0, 1]`.
 * Priority tiers:
 * 1. Exact match (`1.0`)
 * 2. Prefix match (`0.92 - 0.98`)
 * 3. Word-boundary match (`0.84 - 0.91`)
 * 4. Contiguous substring match (`0.72 - 0.83`)
 * 5. Multi-token match (`0.50 - 0.88`)
 * 6. Fuzzy subsequence match (`0.15 - 0.68`)
 */
export function scoreTextMatch(
  text: string,
  query: string,
  options?: { readonly caseSensitive?: boolean },
): TextMatchResult {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return { score: 1 };
  }
  if (!text) {
    return { score: 0 };
  }

  const caseSensitive = options?.caseSensitive ?? false;
  const normalized = normalizeTargetText(text, caseSensitive);
  const needle = caseSensitive ? trimmedQuery : trimmedQuery.toLowerCase();

  // Direct full-query match first (exact, prefix, word-boundary, substring)
  const direct = scoreSingleToken(text, normalized, needle);
  const tokens = needle.split(/\s+/).filter(Boolean);

  if (tokens.length <= 1) {
    return direct;
  }

  // For multi-token queries, if direct contiguous match was strong (>= 0.72), return it
  if (direct.score >= 0.72) {
    return direct;
  }

  // Score each token independently against the same field
  let totalScore = 0;
  let inOrder = true;
  let prevStart = -1;
  const allPositions: number[] = [];

  for (const token of tokens) {
    const match = scoreSingleToken(text, normalized, token);
    if (match.score <= 0) {
      // Fall back to direct fuzzy match (if spaces happened to match)
      return direct;
    }
    totalScore += match.score;
    const firstRange = match.indices?.[0];
    if (firstRange) {
      if (firstRange[0] < prevStart) {
        inOrder = false;
      }
      prevStart = firstRange[0];
      for (const [s, e] of match.indices!) {
        for (let p = s; p < e; p++) {
          allPositions.push(p);
        }
      }
    }
  }

  const avg = totalScore / tokens.length;
  const orderMultiplier = inOrder ? 0.92 : 0.85;
  const combined = Math.min(0.88, avg * orderMultiplier);

  if (combined > direct.score) {
    return {
      score: Number(combined.toFixed(4)),
      indices: mergeIndices(allPositions),
    };
  }

  return direct;
}

const FIELD_WEIGHTS = {
  label: 1.0,
  keywords: 0.9,
  subtitle: 0.8,
  description: 0.72,
  group: 0.55,
  shortcut: 0.5,
} as const;

function scoreItemSingleQuery<TItem extends CommandItemBase>(
  item: TItem,
  query: string,
  options: {
    groupHeading?: string;
    caseSensitive: boolean;
    matchGroupHeading: boolean;
  },
): {
  score: number;
  matchedField: CommandMatchField;
  matchIndices?: readonly (readonly [number, number])[];
} {
  let bestScore = 0;
  let bestField: CommandMatchField = "none";
  let bestLabelIndices: readonly (readonly [number, number])[] | undefined;

  const tryField = (
    text: string | undefined,
    field: keyof typeof FIELD_WEIGHTS,
  ) => {
    if (!text) {
      return;
    }
    const result = scoreTextMatch(text, query, {
      caseSensitive: options.caseSensitive,
    });
    if (result.score <= 0) {
      return;
    }
    const weighted = Number((result.score * FIELD_WEIGHTS[field]).toFixed(4));
    if (weighted > bestScore) {
      bestScore = weighted;
      bestField = field;
      bestLabelIndices = field === "label" ? result.indices : undefined;
    }
  };

  tryField(item.label, "label");

  if (item.keywords && item.keywords.length > 0) {
    for (const kw of item.keywords) {
      tryField(kw, "keywords");
    }
  }

  tryField(item.subtitle, "subtitle");
  tryField(item.description, "description");

  if (options.matchGroupHeading && options.groupHeading) {
    tryField(options.groupHeading, "group");
  }

  if (item.displayShortcut) {
    tryField(item.displayShortcut, "shortcut");
  }
  if (typeof item.shortcut === "string") {
    tryField(item.shortcut, "shortcut");
  } else if (Array.isArray(item.shortcut)) {
    tryField(item.shortcut.join("+"), "shortcut");
  }

  return {
    score: bestScore,
    matchedField: bestField,
    matchIndices: bestLabelIndices,
  };
}

/**
 * Scores a single `CommandItem` against `query`. Returns `null` if excluded
 * (e.g. disabled when `includeDisabled` is `false`, or below `minScore`).
 */
export function scoreCommandItem<TItem extends CommandItemBase>(
  item: TItem,
  query: string,
  options?: CommandPaletteFilterOptions,
): ScoredCommandItem<TItem> | null {
  const includeDisabled = options?.includeDisabled ?? true;
  if (!includeDisabled && item.disabled) {
    return null;
  }

  const trimmed = query.trim();
  const groupId = options?.groupId;
  const groupHeading = options?.groupHeading;

  if (!trimmed) {
    return {
      item,
      score: 1,
      groupId,
      groupHeading,
      matchedField: "none",
    };
  }

  const minScore = options?.minScore ?? 0;

  if (item.forceMatch) {
    const forcedScore = item.score ?? options?.forceMatchScore ?? 0.5;
    if (forcedScore <= minScore) {
      return null;
    }
    return {
      item,
      score: forcedScore,
      groupId,
      groupHeading,
      matchedField: "forceMatch",
    };
  }

  const caseSensitive = options?.caseSensitive ?? false;
  const matchGroupHeading = options?.matchGroupHeading ?? true;

  let best = scoreItemSingleQuery(item, trimmed, {
    groupHeading,
    caseSensitive,
    matchGroupHeading,
  });

  // Cross-field multi-token fallback (e.g. "workspace settings" where
  // "workspace" matches groupHeading and "settings" matches label).
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && best.score <= 0) {
    let sum = 0;
    let allMatched = true;
    const labelPositions: number[] = [];

    for (const token of tokens) {
      const tokenResult = scoreItemSingleQuery(item, token, {
        groupHeading,
        caseSensitive,
        matchGroupHeading,
      });
      if (tokenResult.score <= 0) {
        allMatched = false;
        break;
      }
      sum += tokenResult.score;
      if (tokenResult.matchedField === "label" && tokenResult.matchIndices) {
        for (const [s, e] of tokenResult.matchIndices) {
          for (let p = s; p < e; p++) {
            labelPositions.push(p);
          }
        }
      }
    }

    if (allMatched) {
      const combined = Math.min(0.85, (sum / tokens.length) * 0.9);
      best = {
        score: Number(combined.toFixed(4)),
        matchedField: "multiField",
        matchIndices:
          labelPositions.length > 0 ? mergeIndices(labelPositions) : undefined,
      };
    }
  }

  if (best.score <= minScore) {
    return null;
  }

  return {
    item,
    score: best.score,
    groupId,
    groupHeading,
    matchedField: best.matchedField,
    matchIndices: best.matchIndices,
  };
}

/**
 * Pure fuzzy, substring, word-boundary, and keyword command filter.
 * Matches across `label`, `keywords`, `subtitle`, `description`, `groupHeading`,
 * and shortcut text. Preserves original order on ties and when query is empty.
 */
export function filterCommandItems<TItem extends CommandItemBase>(
  items: readonly TItem[],
  query: string,
  options?: CommandPaletteFilterOptions,
): ScoredCommandItem<TItem>[] {
  const scored: ScoredCommandItem<TItem>[] = [];

  for (const item of items) {
    const result = scoreCommandItem(item, query, options);
    if (result) {
      scored.push(result);
    }
  }

  const trimmed = query.trim();
  const sortByScore = options?.sortByScore ?? true;

  if (trimmed && sortByScore) {
    scored.sort((a, b) => b.score - a.score);
  }

  return scored;
}

/**
 * Filters and scores an array of `CommandGroup`s against `query`, preserving
 * explicit group priority and insertion order (or optionally sorting groups
 * by highest item score via `sortGroupsByScore: true`).
 */
export function filterCommandGroups<TItem extends CommandItemBase>(
  groups: readonly CommandGroup<TItem>[],
  query: string,
  options?: FilterCommandGroupsOptions,
): FilteredCommandGroup<TItem>[] {
  const includeEmptyGroups = options?.includeEmptyGroups ?? false;
  const sortGroupsByScore = options?.sortGroupsByScore ?? false;
  const trimmed = query.trim();

  const indexed: {
    group: FilteredCommandGroup<TItem>;
    priority: number;
    originalIndex: number;
  }[] = [];

  groups.forEach((group, originalIndex) => {
    if (group.hidden) {
      return;
    }

    const filteredItems = filterCommandItems(group.items, query, {
      ...options,
      groupId: group.id,
      groupHeading: group.heading,
    });

    if (!includeEmptyGroups && filteredItems.length === 0) {
      return;
    }

    let maxScore = 0;
    for (const entry of filteredItems) {
      if (entry.score > maxScore) {
        maxScore = entry.score;
      }
    }

    indexed.push({
      group: {
        id: group.id,
        heading: group.heading,
        items: filteredItems,
        priority: group.priority,
        source: group.source,
        maxScore,
      },
      priority: group.priority ?? 0,
      originalIndex,
    });
  });

  indexed.sort((a, b) => {
    if (b.priority !== a.priority) {
      return b.priority - a.priority;
    }
    if (trimmed && sortGroupsByScore && b.group.maxScore !== a.group.maxScore) {
      return b.group.maxScore - a.group.maxScore;
    }
    return a.originalIndex - b.originalIndex;
  });

  return indexed.map((entry) => entry.group);
}
