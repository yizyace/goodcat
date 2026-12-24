export type DressUpPlayer = 1 | 2;

export const CAPE_COLOURS: readonly { name: string; value: string }[] = [
  { name: "Ruby", value: "#c62828" },
  { name: "Ocean", value: "#1565c0" },
  { name: "Forest", value: "#2e7d32" },
  { name: "Amber", value: "#ef6c00" },
  { name: "Violet", value: "#6a1b9a" },
  { name: "Teal", value: "#00838f" },
];

export const CAPE_COLOUR_STORAGE_KEY = "goodcat.dressUp.v1";
const validIndex = (index: number): boolean => Number.isInteger(index) && index >= 0 && index <= CAPE_COLOURS.length;

function readEntries(storage: Pick<Storage, "getItem"> | null | undefined): Record<string, unknown> {
  try {
    const raw = storage?.getItem(CAPE_COLOUR_STORAGE_KEY);
    if (!raw) return {};
    const value: unknown = JSON.parse(raw);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch { return {}; }
}

export function readCapeColourIndex(storage: Pick<Storage, "getItem"> | null | undefined, player: DressUpPlayer): number {
  const entry = readEntries(storage)[String(player)];
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return 0;
  const cape = (entry as { cape?: unknown }).cape;
  return typeof cape === "number" && validIndex(cape) ? cape : 0;
}

export function writeCapeColourIndex(storage: Pick<Storage, "getItem" | "setItem"> | null | undefined, player: DressUpPlayer, index: number): void {
  if (!validIndex(index) || !storage) return;
  try {
    const entries = readEntries(storage);
    const existing = entries[String(player)];
    const entry = existing !== null && typeof existing === "object" && !Array.isArray(existing) ? existing as Record<string, unknown> : {};
    entries[String(player)] = { ...entry, cape: index };
    storage.setItem(CAPE_COLOUR_STORAGE_KEY, JSON.stringify(entries));
  } catch { /* Storage is optional; keep playing. */ }
}

export function nextCapeColourIndex(index: number): number {
  return ((validIndex(index) ? index : 0) + 1) % (CAPE_COLOURS.length + 1);
}

export function getCapeColour<T extends { cape: string }>(hero: T, index: number): T {
  const selected = validIndex(index) ? index : 0;
  return { ...hero, cape: selected === 0 ? hero.cape : CAPE_COLOURS[selected - 1].value };
}
