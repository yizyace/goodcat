export const LIFETIME_RESCUES_STORAGE_KEY = "goodcat.homeSafe";
export const LIFETIME_RESCUES_INK = "#a8f5d0";
export const LIFETIME_RESCUES_Y = 484;

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "getItem" | "setItem">;

export function readLifetimeRescues(storage?: ReadStorage): number {
  try {
    const value = (storage ?? globalThis.localStorage).getItem(LIFETIME_RESCUES_STORAGE_KEY);
    if (value === null || !/^(0|[1-9]\d*)$/.test(value)) return 0;
    const total = Number(value);
    return Number.isSafeInteger(total) ? total : 0;
  } catch {
    return 0;
  }
}

export function addLifetimeRescues(amount: number, storage?: WriteStorage): number {
  const target = storage ?? (() => { try { return globalThis.localStorage; } catch { return undefined; } })();
  const current = readLifetimeRescues(target);
  if (!Number.isSafeInteger(amount) || amount <= 0) return current;
  const result = current + amount;
  if (!Number.isSafeInteger(result)) return current;
  try {
    target?.setItem(LIFETIME_RESCUES_STORAGE_KEY, String(result));
    return target ? result : current;
  } catch {
    return current;
  }
}
