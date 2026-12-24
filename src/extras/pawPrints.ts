export const PAW_PRINT_SPACING = 26;
export const PAW_PRINT_LIFETIME_MS = 1400;
export const MAX_PAW_PRINTS_PER_HERO = 40;
export const PAW_PRINT_SIZE = 8;
export const PAW_PRINT_TRAIL_OFFSET = 32;

export type PawPrintHeroInput = Readonly<{
  id: string;
  x: number;
  y: number;
  cape: string;
  bitsyTrail: boolean;
}>;

export type PawPrint = Readonly<{ x: number; y: number; color: string; createdAt: number }>;
export type PawPrintTrack = { lastX: number; lastY: number; distanceSincePrint: number; prints: PawPrint[] };
export type PawPrintState = Map<string, PawPrintTrack>;

export function createPawPrintState(): PawPrintState {
  return new Map();
}

export function advancePawPrints(state: PawPrintState, heroes: readonly PawPrintHeroInput[], now: number): void {
  const present = new Set<string>();
  for (const hero of heroes) {
    present.add(hero.id);
    let track = state.get(hero.id);
    if (!track) {
      state.set(hero.id, { lastX: hero.x, lastY: hero.y, distanceSincePrint: 0, prints: [] });
      continue;
    }
    track.prints = track.prints.filter(print => now - print.createdAt < PAW_PRINT_LIFETIME_MS);
    const dx = hero.x - track.lastX;
    const dy = hero.y - track.lastY;
    const distance = Math.hypot(dx, dy);
    if (hero.bitsyTrail || distance === 0) {
      track.lastX = hero.x;
      track.lastY = hero.y;
      if (hero.bitsyTrail) track.distanceSincePrint = 0;
      continue;
    }
    const ux = dx / distance;
    const uy = dy / distance;
    let travelled = 0;
    let untilNext = PAW_PRINT_SPACING - track.distanceSincePrint;
    while (travelled + untilNext <= distance) {
      travelled += untilNext;
      track.prints.push({
        x: track.lastX + ux * travelled - ux * PAW_PRINT_TRAIL_OFFSET,
        y: track.lastY + uy * travelled - uy * PAW_PRINT_TRAIL_OFFSET,
        color: hero.cape,
        createdAt: now,
      });
      untilNext = PAW_PRINT_SPACING;
    }
    track.distanceSincePrint = (track.distanceSincePrint + distance) % PAW_PRINT_SPACING;
    track.lastX = hero.x;
    track.lastY = hero.y;
    if (track.prints.length > MAX_PAW_PRINTS_PER_HERO) track.prints.splice(0, track.prints.length - MAX_PAW_PRINTS_PER_HERO);
  }
  for (const id of state.keys()) if (!present.has(id)) state.delete(id);
}

export function getVisiblePawPrints(state: PawPrintState, heroId: string, now: number): readonly PawPrint[] {
  return (state.get(heroId)?.prints ?? []).filter(print => now - print.createdAt >= 0 && now - print.createdAt < PAW_PRINT_LIFETIME_MS);
}
