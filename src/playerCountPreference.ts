export type PlayerCount = 1 | 2;

export const PLAYER_COUNT_STORAGE_KEY = "goodcat.playerCount";

function getDefaultStorage(): Storage {
  if (typeof window !== "undefined") return window.localStorage;
  return globalThis.localStorage;
}

export function readPlayerCountPreference(
  storage?: Pick<Storage, "getItem">,
): PlayerCount {
  try {
    const target = storage ?? getDefaultStorage();
    const value = target.getItem(PLAYER_COUNT_STORAGE_KEY);
    return value === "2" ? 2 : 1;
  } catch {
    return 1;
  }
}

export function writePlayerCountPreference(
  count: PlayerCount,
  storage?: Pick<Storage, "setItem">,
): void {
  try {
    const target = storage ?? getDefaultStorage();
    target.setItem(PLAYER_COUNT_STORAGE_KEY, String(count));
  } catch {
    // Storage can be unavailable or disabled; gameplay should still work.
  }
}
