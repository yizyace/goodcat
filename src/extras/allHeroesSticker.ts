export const ALL_HEROES_STICKER_KEY = "goodcat.sticker.03" as const;
export const ALL_HEROES_STICKER_NAME = "Hero Buddy" as const;
export const ALL_HEROES_STICKER_MESSAGE = "New sticker: Hero Buddy" as const;
export const ALL_HEROES_STICKER_INK = "#ffffff" as const;
export const ALL_HEROES_STICKER_TEXT = "18 px" as const;
export const ALL_HEROES_STICKER_DURATION_MS = 4000 as const;
export const ALL_HEROES_PLAYED_KEY = "goodcat.heroesPlayed" as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function recordPlayedHeroes(
  heroIds: readonly string[],
  allHeroIds: readonly string[],
  storage: StorageLike | null,
): boolean {
  if (!storage || heroIds.length === 0 || allHeroIds.length === 0) return false;
  try {
    if (storage.getItem(ALL_HEROES_STICKER_KEY) === "yes") return false;
    const saved = storage.getItem(ALL_HEROES_PLAYED_KEY);
    let progress: string[] = [];
    if (saved !== null) {
      try {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) progress = parsed.filter((id): id is string => typeof id === "string");
      } catch { /* malformed progress starts fresh */ }
    }
    const allowed = new Set(allHeroIds);
    const played = new Set(progress.filter((id) => allowed.has(id)));
    for (const id of heroIds) if (allowed.has(id)) played.add(id);
    storage.setItem(ALL_HEROES_PLAYED_KEY, JSON.stringify([...played]));
    if (allHeroIds.some((id) => !played.has(id))) return false;
    storage.setItem(ALL_HEROES_STICKER_KEY, "yes");
    return true;
  } catch {
    return false;
  }
}
