export const LEVEL_NAMES: readonly string[] = [
  "Pancake Morning",
  "Tiptoe Night",
  "Washing Line Street",
  "Owl Hour",
  "Ice Cream Weather",
  "Moonbeam Alley",
  "The Long Way Home",
];

export function getLevelName(level: number): string | undefined {
  if (!Number.isInteger(level) || level < 1 || level > LEVEL_NAMES.length) return undefined;
  return LEVEL_NAMES[level - 1];
}

export function formatLevelBanner(level: number, isNight: boolean): string {
  const name = getLevelName(level);
  return `LEVEL ${level}${name ? ` — ${name}` : ""}${isNight ? " — NIGHT" : ""}`;
}
