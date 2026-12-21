export const SOUND_MUTED_STORAGE_KEY = "goodcat.soundMuted";

export type StorageLike = Pick<Storage, "getItem" | "setItem">;

export interface SoundController {
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  toggle(): boolean;
}

export function readSoundMutedPreference(storage?: Pick<Storage, "getItem">): boolean {
  try {
    const target = storage ?? globalThis.localStorage;
    return target.getItem(SOUND_MUTED_STORAGE_KEY) === "true";
  } catch { return false; }
}

export function writeSoundMutedPreference(muted: boolean, storage?: Pick<Storage, "setItem">): void {
  try { (storage ?? globalThis.localStorage).setItem(SOUND_MUTED_STORAGE_KEY, muted ? "true" : "false"); } catch { /* inaccessible storage */ }
}

export function shouldToggleMute(key: string, repeat: boolean, editing: boolean): boolean {
  return !repeat && !editing && key.toLowerCase() === "m";
}
