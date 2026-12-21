import { describe, expect, it } from 'vitest';
import { countKittens, type KittenRosterEntry } from '../src/game/kittenCounts';

describe('countKittens', () => {
  it('handles an empty roster', () => {
    expect(countKittens([])).toEqual({ rescued: 0, remaining: 0 });
  });
  it('handles all unsaved', () => {
    expect(countKittens([{ saved: false }, { saved: false }])).toEqual({ rescued: 0, remaining: 2 });
  });
  it('handles all saved', () => {
    expect(countKittens([{ saved: true }, { saved: true }])).toEqual({ rescued: 2, remaining: 0 });
  });
  it('handles mixed', () => {
    expect(countKittens([{ saved: true }, { saved: false }])).toEqual({ rescued: 1, remaining: 1 });
  });
  it('does not mutate the roster and ignores extra fields', () => {
    const roster = [{ saved: true, x: 1 }, { saved: false, x: 2 }];
    const copy = JSON.parse(JSON.stringify(roster));
    countKittens(roster);
    expect(roster).toEqual(copy);
  });
  it('excludes a boss that is held outside the roster', () => {
    const roster = [{ saved: false }, { saved: true }];
    const boss = { saved: false };
    expect(countKittens(roster)).toEqual({ rescued: 1, remaining: 1 });
    expect(boss.saved).toBe(false);
  });
  it('reflects current flags after repeated and simultaneous saves', () => {
    const roster: KittenRosterEntry[] = [{ saved: false }, { saved: false }, { saved: false }];
    expect(countKittens(roster)).toEqual({ rescued: 0, remaining: 3 });
    roster[0].saved = true;
    roster[2].saved = true;
    expect(countKittens(roster)).toEqual({ rescued: 2, remaining: 1 });
    roster[0].saved = true; // repeated save is not double counted
    expect(countKittens(roster)).toEqual({ rescued: 2, remaining: 1 });
  });
  it('recomputes from a fresh roster on a new level', () => {
    const prev = [{ saved: true }, { saved: true }];
    expect(countKittens(prev).rescued).toBe(2);
    expect(countKittens([{ saved: false }, { saved: false }, { saved: false }])).toEqual({ rescued: 0, remaining: 3 });
  });
});
