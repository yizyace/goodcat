export type HeroSelectionPlayer = 1 | 2;

function key(player: HeroSelectionPlayer): string {
  return `goodcat.lastHero.player${player}`;
}

export function readHeroSelectionPreference(
  storage: Pick<Storage, "getItem"> | null | undefined,
  player: HeroSelectionPlayer,
  validHeroIds: readonly string[],
): string | null {
  try {
    const value = storage?.getItem(key(player));
    return value && validHeroIds.includes(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeHeroSelectionPreference(
  storage: Pick<Storage, "setItem"> | null | undefined,
  player: HeroSelectionPlayer,
  heroId: string,
): void {
  try {
    storage?.setItem(key(player), heroId);
  } catch {
    // Preferences are optional when browser storage is unavailable.
  }
}

export function initialHeroSelectionIndex(
  heroIds: readonly string[],
  rememberedHeroId: string | null,
  unavailableHeroIds: readonly string[] = [],
): number {
  const rememberedIndex = heroIds.indexOf(rememberedHeroId ?? "");
  if (rememberedIndex < 0) return 0;
  if (!unavailableHeroIds.includes(rememberedHeroId!)) return rememberedIndex;
  for (let offset = 1; offset < heroIds.length; offset++) {
    const index = (rememberedIndex + offset) % heroIds.length;
    if (!unavailableHeroIds.includes(heroIds[index])) return index;
  }
  return 0;
}
