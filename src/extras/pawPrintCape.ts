export const PAW_PRINT_DRESS_UP_STORAGE_KEY = "goodcat.dressUp.v1";

export const PAW_PRINT_CAPE_COLOURS = [
  "#c62828",
  "#1565c0",
  "#2e7d32",
  "#ef6c00",
  "#6a1b9a",
  "#00838f",
] as const;

export function resolvePawPrintCape(heroCape: string, storedEntry: string | null, player: number): string {
  if (storedEntry === null) return heroCape;
  try {
    const entries: unknown = JSON.parse(storedEntry);
    if (typeof entries !== "object" || entries === null || Array.isArray(entries)) return heroCape;
    const entry = (entries as Record<string, unknown>)[String(player)];
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return heroCape;
    const cape = (entry as Record<string, unknown>).cape;
    if (typeof cape !== "number" || !Number.isInteger(cape) || cape < 0 || cape > PAW_PRINT_CAPE_COLOURS.length) return heroCape;
    return cape === 0 ? heroCape : PAW_PRINT_CAPE_COLOURS[cape - 1];
  } catch {
    return heroCape;
  }
}
