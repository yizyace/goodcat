export const LOW_FLASH_STORAGE_KEY = "goodcat.lowFlash";
export type LowFlashScreen = "title" | "picker" | "playing" | "paused" | "other";
export type LowFlashEvent = "change";
export interface LowFlashChangeDetail { enabled: boolean }
export interface LowFlashPreference {
  readonly enabled: boolean;
  toggle(screen: LowFlashScreen, event?: Pick<KeyboardEvent, "key" | "repeat" | "target">): boolean;
  subscribe(listener: (enabled: boolean) => void): () => void;
}
type StorageLike = Pick<Storage, "getItem" | "setItem">;
function safeStorage(storage?: StorageLike): StorageLike | undefined {
  if (storage) return storage;
  try { return typeof localStorage === "undefined" ? undefined : localStorage; } catch { return undefined; }
}
export function readLowFlash(storage?: StorageLike): boolean {
  try { return safeStorage(storage)?.getItem(LOW_FLASH_STORAGE_KEY) === "true"; } catch { return false; }
}
export function createLowFlashPreference(storage?: StorageLike, eventTarget?: Pick<EventTarget, "dispatchEvent">, initial?: boolean): LowFlashPreference {
  let enabled = initial ?? readLowFlash(storage);
  const listeners = new Set<(enabled: boolean) => void>();
  return {
    get enabled() { return enabled; },
    toggle(screen, event) {
      if (!event || !["title", "picker", "playing", "paused"].includes(screen) || event.key.toLowerCase() !== "f" || event.repeat) return false;
      const t = event.target as (EventTarget & { tagName?: string; isContentEditable?: boolean }) | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? ""))) return false;
      enabled = !enabled;
      try { safeStorage(storage)?.setItem(LOW_FLASH_STORAGE_KEY, String(enabled)); } catch { /* in-memory setting remains usable */ }
      listeners.forEach((listener) => listener(enabled));
      try {
        const target = eventTarget ?? (typeof window === "undefined" ? undefined : window);
        const EventCtor = target && typeof CustomEvent !== "undefined" ? CustomEvent : undefined;
        if (target && EventCtor) target.dispatchEvent(new EventCtor("lowflashchange", { detail: { enabled } }));
      } catch { /* event notification is best effort */ }
      return true;
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
