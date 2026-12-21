import type { Character } from "./gameplay";

export interface RandomHeroSelectionInput {
  readonly characters: readonly Character[];
  readonly currentIndex: number;
  /** Already-picked teammates; P1 is empty, P2 contains P1's character. */
  readonly picked: readonly Character[];
  /** A random value in [0, 1), injectable so tests are deterministic. */
  readonly randomValue: number;
}

export interface RandomHeroSelectionResult {
  readonly index: number;
  readonly character: Character;
}

export function chooseRandomAvailableHero(input: RandomHeroSelectionInput): RandomHeroSelectionResult {
  const available = input.characters
    .map((character, index) => ({ character, index }))
    .filter(({ character }) => !input.picked.some((picked) => picked.id === character.id));
  if (available.length === 0 || input.randomValue < 0 || input.randomValue >= 1 || !Number.isFinite(input.randomValue)) {
    throw new RangeError("No available hero or randomValue outside [0, 1)");
  }
  return available[Math.floor(input.randomValue * available.length)];
}
