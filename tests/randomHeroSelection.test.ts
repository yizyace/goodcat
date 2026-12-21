import { describe, expect, it } from "vitest";
import { CHARACTERS, selectCharacter } from "../src/gameplay";
import { chooseRandomAvailableHero } from "../src/randomHeroSelection";

const ROSTER = ["sparks", "ginny", "buddy", "bitsy", "luna"];
const pick = (currentIndex: number, picked: typeof CHARACTERS, randomValue: number) =>
  chooseRandomAvailableHero({ characters: CHARACTERS, currentIndex, picked, randomValue });

describe("real roster order", () => {
  it("matches CHARACTERS", () => {
    expect(CHARACTERS.map((c) => c.id)).toEqual(ROSTER);
  });
});

describe("chooseRandomAvailableHero solo/P1 (fifths)", () => {
  const mids = [0.1, 0.3, 0.5, 0.7, 0.9];
  it.each(mids.map((v, i) => [v, i] as const))("randomValue %f -> index %i", (v, i) => {
    const r = pick(0, [], v);
    expect(r.index).toBe(i);
    expect(r.character).toBe(CHARACTERS[i]);
  });
  it("bin edges", () => {
    expect(pick(2, [], 0).index).toBe(0);
    expect(pick(2, [], 0.19999).index).toBe(0);
    expect(pick(2, [], 0.2).index).toBe(1);
    expect(pick(2, [], 0.4).index).toBe(2);
    expect(pick(2, [], 0.6).index).toBe(3);
    expect(pick(2, [], 0.8).index).toBe(4);
    expect(pick(2, [], 0.9999999).index).toBe(4);
  });
  it("can return the current choice", () => {
    for (let cur = 0; cur < 5; cur++) expect(pick(cur, [], cur * 0.2 + 0.1).index).toBe(cur);
  });
  it("deterministic sample: 0 -> Sparks", () => {
    expect(pick(0, [], 0)).toEqual({ index: 0, character: CHARACTERS[0] });
    expect(pick(0, [], 0).character.id).toBe("sparks");
  });
});

describe("chooseRandomAvailableHero P2 (quarters, excludes P1 lock)", () => {
  for (let lock = 0; lock < 5; lock++) {
    const expected = [0, 1, 2, 3, 4].filter((i) => i !== lock);
    it(`P1 locked ${CHARACTERS[lock].id}`, () => {
      [0.1, 0.35, 0.6, 0.85].forEach((v, bin) => {
        const r = pick(lock, [CHARACTERS[lock]], v);
        expect(r.index).toBe(expected[bin]);
        expect(r.character).toBe(CHARACTERS[expected[bin]]);
        expect(r.character.id).not.toBe(CHARACTERS[lock].id);
      });
      expect(pick(0, [CHARACTERS[lock]], 0.25).index).toBe(expected[1]);
      expect(pick(0, [CHARACTERS[lock]], 0.2499).index).toBe(expected[0]);
      expect(pick(0, [CHARACTERS[lock]], 0.99).index).toBe(expected[3]);
    });
    it(`P1 lock ${CHARACTERS[lock].id} is never returned and result is accepted by selectCharacter`, () => {
      for (let k = 0; k < 100; k++) {
        const r = pick(lock, [CHARACTERS[lock]], k / 100);
        expect(r.index).not.toBe(lock);
        expect(selectCharacter(2, 2, r.index, [CHARACTERS[lock]])).not.toBeNull();
      }
    });
  }
  it("deterministic sample: Ginny locked, current Luna, 0.99 -> Luna", () => {
    expect(pick(4, [CHARACTERS[1]], 0.99)).toEqual({ index: 4, character: CHARACTERS[4] });
  });
  it("P2 can return current choice", () => {
    expect(pick(3, [CHARACTERS[0]], 0.5).index).toBe(3);
  });
});

describe("chooseRandomAvailableHero contract", () => {
  it("does not mutate input", () => {
    const chars = [...CHARACTERS];
    const picked = [CHARACTERS[2]];
    const before = JSON.stringify({ chars, picked });
    chooseRandomAvailableHero({ characters: chars, currentIndex: 0, picked, randomValue: 0.5 });
    expect(JSON.stringify({ chars, picked })).toBe(before);
  });
  it.each([-0.01, 1, 1.5, NaN])("throws RangeError for randomValue %f", (v) => {
    expect(() => pick(0, [], v)).toThrow(RangeError);
  });
  it("throws RangeError when none available", () => {
    expect(() => pick(0, [...CHARACTERS], 0.5)).toThrow(RangeError);
  });
  it("selection never confirms: selectCharacter state is independent", () => {
    const before = selectCharacter(1, 1, 2, []);
    pick(2, [], 0.7);
    expect(selectCharacter(1, 1, 2, [])).toEqual(before);
  });
});
