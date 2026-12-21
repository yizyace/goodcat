export type KittenRosterEntry = { saved: boolean };
export type KittenCounts = { rescued: number; remaining: number };

export function countKittens(roster: readonly KittenRosterEntry[]): KittenCounts {
  let rescued = 0;
  let remaining = 0;
  for (const kitten of roster) {
    if (kitten.saved) rescued++;
    else remaining++;
  }
  return { rescued, remaining };
}
