import { describe, expect, it } from "vitest";
import {
  initialHeroSelectionIndex,
  readHeroSelectionPreference,
  writeHeroSelectionPreference,
} from "../src/heroSelectionPreference";

const IDS = ["sparks", "ginny", "buddy", "bitsy", "luna"] as const;
const P1_KEY = "goodcat.lastHero.player1";
const P2_KEY = "goodcat.lastHero.player2";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

describe("hero preference storage", () => {
  it("keeps each player's memory under its own key", () => {
    const storage = fakeStorage();
    writeHeroSelectionPreference(storage, 1, "buddy");
    writeHeroSelectionPreference(storage, 2, "luna");
    expect(Object.fromEntries(storage.data)).toEqual({ [P1_KEY]: "buddy", [P2_KEY]: "luna" });
    expect(readHeroSelectionPreference(storage, 1, IDS)).toBe("buddy");
    expect(readHeroSelectionPreference(storage, 2, IDS)).toBe("luna");
    writeHeroSelectionPreference(storage, 1, "ginny");
    expect(readHeroSelectionPreference(storage, 2, IDS)).toBe("luna");
  });

  it("reads null when nothing is remembered", () => {
    expect(readHeroSelectionPreference(fakeStorage(), 1, IDS)).toBeNull();
    expect(readHeroSelectionPreference(fakeStorage(), 2, IDS)).toBeNull();
  });

  it.each(["", "nobody", "GINNY", " ginny", "1", "null"])("treats unknown value %j as absent", (raw) => {
    const storage = fakeStorage({ [P1_KEY]: raw, [P2_KEY]: raw });
    expect(readHeroSelectionPreference(storage, 1, IDS)).toBeNull();
    expect(readHeroSelectionPreference(storage, 2, IDS)).toBeNull();
  });

  it("tolerates missing storage and throwing accessors", () => {
    const blocked = {
      getItem: (): string | null => { throw new Error("blocked"); },
      setItem: (): void => { throw new Error("quota"); },
    };
    for (const storage of [blocked, null, undefined]) {
      expect(readHeroSelectionPreference(storage, 1, IDS)).toBeNull();
      expect(() => writeHeroSelectionPreference(storage, 2, "luna")).not.toThrow();
    }
  });
});

describe("initial hero index", () => {
  it.each(IDS.map((id, index) => [id, index] as const))("starts on remembered %s", (id, index) => {
    expect(initialHeroSelectionIndex(IDS, id)).toBe(index);
  });

  it.each([null, "nobody", ""])("defaults to 0 for %j", (id) => {
    expect(initialHeroSelectionIndex(IDS, id)).toBe(0);
  });

  it.each([
    ["ginny", ["ginny"], 2],
    ["luna", ["luna"], 0],
    ["bitsy", ["bitsy", "luna"], 0],
    ["luna", ["luna", "sparks", "ginny"], 2],
  ] as const)("from unavailable %s skips %j to index %i", (id, taken, expected) => {
    expect(initialHeroSelectionIndex(IDS, id, taken)).toBe(expected);
  });

  it("ignores an unavailable hero other than the remembered one", () => {
    expect(initialHeroSelectionIndex(IDS, "buddy", ["sparks"])).toBe(2);
  });

  it("falls back to 0 when no hero is free", () => {
    expect(initialHeroSelectionIndex(IDS, "buddy", IDS)).toBe(0);
  });
});
