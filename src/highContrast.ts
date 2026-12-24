export const HIGH_CONTRAST_STORAGE_KEY = "goodcat.highContrast";
export type HighContrastScreen = "title" | "picker" | "playing" | "paused" | "other";
export interface HighContrastPreference {
  readonly enabled: boolean;
  toggle(screen: HighContrastScreen, event?: Pick<KeyboardEvent, "key" | "repeat" | "target">): boolean;
  subscribe(listener: (enabled: boolean) => void): () => void;
}
type StorageLike = Pick<Storage, "getItem" | "setItem">;
function safeStorage(storage?: StorageLike): StorageLike | undefined {
  if (storage) return storage;
  try { return typeof localStorage === "undefined" ? undefined : localStorage; } catch { return undefined; }
}
export function readHighContrast(storage?: Pick<Storage, "getItem">): boolean {
  try { return safeStorage(storage as StorageLike | undefined)?.getItem(HIGH_CONTRAST_STORAGE_KEY) === "true"; } catch { return false; }
}
function initialHighContrast(storage?: StorageLike): boolean {
  try {
    const saved = safeStorage(storage)?.getItem(HIGH_CONTRAST_STORAGE_KEY);
    if (saved === "true") return true;
    if (saved === "false") return false;
  } catch { /* unavailable storage falls back to the system preference */ }
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-contrast: more)").matches;
  } catch { return false; }
}
export function createHighContrastPreference(storage?: StorageLike, initial?: boolean): HighContrastPreference {
  let enabled = initial ?? initialHighContrast(storage);
  const listeners = new Set<(enabled: boolean) => void>();
  return {
    get enabled() { return enabled; },
    toggle(screen, event) {
      if (!event || !["title", "picker", "playing", "paused"].includes(screen) || typeof event.key !== "string" || event.key.toLowerCase() !== "v" || event.repeat) return false;
      const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName ?? ""))) return false;
      enabled = !enabled;
      try { safeStorage(storage)?.setItem(HIGH_CONTRAST_STORAGE_KEY, String(enabled)); } catch { /* in-memory setting remains usable */ }
      listeners.forEach(listener => listener(enabled));
      return true;
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
