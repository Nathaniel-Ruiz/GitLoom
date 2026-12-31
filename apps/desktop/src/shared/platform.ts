/**
 * Lightweight OS platform detection so keyboard shortcut badges, placeholders,
 * and tooltips display `⌘` on macOS and `Ctrl` on Windows / Linux.
 */
export const IS_MAC: boolean = (() => {
  if (typeof navigator === "undefined") {
    return false;
  }
  const uaDataPlatform = (
    navigator as Navigator & { userAgentData?: { platform?: string } }
  ).userAgentData?.platform;
  const source = uaDataPlatform || navigator.platform || navigator.userAgent || "";
  return /mac|iphone|ipad|ipod/i.test(source);
})();

export function formatShortcut(key: string): string {
  if (key === "Enter") {
    return IS_MAC ? "⌘ + Enter" : "Ctrl + Enter";
  }
  return IS_MAC ? `⌘${key}` : `Ctrl+${key}`;
}
