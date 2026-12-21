export type PlayerCount = 1 | 2;

export const PLAYER_COUNT_STORAGE_KEY = "goodcat.playerCount";

export function readPlayerCountPreference(
  storage?: Pick<Storage, "getItem">,
): PlayerCount {
  try {
    const target = storage ?? window.localStorage;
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
    const target = storage ?? window.localStorage;
    target.setItem(PLAYER_COUNT_STORAGE_KEY, String(count));
  } catch {
    // Storage can be unavailable or disabled; gameplay should still work.
  }
}
