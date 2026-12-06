import type { CommandPlatform } from "./types";

export interface NavigatorLike {
  readonly platform?: string;
  readonly userAgent?: string;
  readonly userAgentData?: {
    readonly platform?: string;
  };
}

/**
 * Detects the host OS platform (`"mac"`, `"windows"`, or `"linux"`).
 * SSR-safe: returns `"linux"` when no browser `navigator` is available.
 */
export function detectPlatform(navigatorLike?: NavigatorLike): CommandPlatform {
  const nav: NavigatorLike | undefined =
    navigatorLike ??
    (typeof navigator !== "undefined"
      ? (navigator as NavigatorLike)
      : undefined);

  if (!nav) {
    return "linux";
  }

  const hint = [
    nav.userAgentData?.platform ?? "",
    nav.platform ?? "",
    nav.userAgent ?? "",
  ]
    .join(" ")
    .toLowerCase();

  if (
    hint.includes("mac") ||
    hint.includes("iphone") ||
    hint.includes("ipad") ||
    hint.includes("ipod") ||
    hint.includes("darwin")
  ) {
    return "mac";
  }

  if (hint.includes("win")) {
    return "windows";
  }

  return "linux";
}

/**
 * Returns `true` when the resolved platform is macOS / Apple.
 */
export function isMacPlatform(platform?: CommandPlatform): boolean {
  return (platform ?? detectPlatform()) === "mac";
}
