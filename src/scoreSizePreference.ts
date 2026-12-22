import type { ScoreSize } from "./scoreSize";

export const SCORE_SIZE_STORAGE_KEY = "goodcat.scoreSize";

export function readScoreSizePreference(storage?: Pick<Storage, "getItem">): ScoreSize | null {
  try {
    const value = (storage ?? globalThis.localStorage).getItem(SCORE_SIZE_STORAGE_KEY);
    return value === "normal" || value === "large" ? value : null;
  } catch {
    return null;
  }
}

export function writeScoreSizePreference(size: ScoreSize, storage?: Pick<Storage, "setItem">): void {
  try {
    (storage ?? globalThis.localStorage).setItem(SCORE_SIZE_STORAGE_KEY, size);
  } catch {
    // The in-memory choice still applies when storage is blocked or full.
  }
}

export function clearScoreSizePreference(storage?: Pick<Storage, "removeItem">): void {
  try {
    (storage ?? globalThis.localStorage).removeItem(SCORE_SIZE_STORAGE_KEY);
  } catch {
    // Automatic sizing still applies for this session.
  }
}
