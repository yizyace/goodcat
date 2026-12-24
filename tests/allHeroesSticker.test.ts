import { describe, expect, it } from "vitest";
import {
  ALL_HEROES_PLAYED_KEY,
  ALL_HEROES_STICKER_DURATION_MS,
  ALL_HEROES_STICKER_INK,
  ALL_HEROES_STICKER_KEY,
  ALL_HEROES_STICKER_MESSAGE,
  ALL_HEROES_STICKER_NAME,
  ALL_HEROES_STICKER_TEXT,
  recordPlayedHeroes,
  type StorageLike,
} from "../src/extras/allHeroesSticker";

const ALL = ["a", "b", "c", "d", "e"] as const;

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
  };
}

// A new call on the same storage stands for a later visit.
const play = (storage: StorageLike | null, ...ids: string[]) => recordPlayedHeroes(ids, ALL, storage);

const progress = (s: ReturnType<typeof fakeStorage>): string[] =>
  (JSON.parse(s.data.get(ALL_HEROES_PLAYED_KEY) ?? "[]") as string[]).slice().sort();

describe("all heroes sticker values", () => {
  it("matches the claimed keys, name, message and presentation", () => {
    expect(ALL_HEROES_STICKER_KEY).toBe("goodcat.sticker.03");
    expect(ALL_HEROES_PLAYED_KEY).toBe("goodcat.heroesPlayed");
    expect(ALL_HEROES_STICKER_NAME).toBe("Hero Buddy");
    expect(ALL_HEROES_STICKER_MESSAGE).toBe("New sticker: Hero Buddy");
    expect(ALL_HEROES_STICKER_INK).toBe("#ffffff");
    expect(ALL_HEROES_STICKER_TEXT).toBe("18 px");
    expect(ALL_HEROES_STICKER_DURATION_MS).toBe(4000);
  });
});

describe("recordPlayedHeroes", () => {
  it("awards on the fifth distinct hero across separate visits", () => {
    const s = fakeStorage();
    for (const id of ["c", "a", "e", "b"]) expect(play(s, id)).toBe(false);
    expect(progress(s)).toEqual(["a", "b", "c", "e"]);
    expect(s.data.has(ALL_HEROES_STICKER_KEY)).toBe(false);

    expect(play(s, "d")).toBe(true);
    expect(progress(s)).toEqual([...ALL]);
    expect(s.data.get(ALL_HEROES_STICKER_KEY)).toBe("yes");
  });

  it("counts both heroes of a two-player game", () => {
    const s = fakeStorage();
    expect(play(s, "a", "b")).toBe(false);
    expect(progress(s)).toEqual(["a", "b"]);
    expect(play(s, "c", "d")).toBe(false);
    expect(play(s, "a", "e")).toBe(true);
    expect(progress(s)).toEqual([...ALL]);
  });

  it("completes when both players bring the last two heroes", () => {
    const s = fakeStorage({ [ALL_HEROES_PLAYED_KEY]: JSON.stringify(["a", "b", "c"]) });
    expect(play(s, "d", "e")).toBe(true);
    expect(progress(s)).toEqual([...ALL]);
    expect(s.data.get(ALL_HEROES_STICKER_KEY)).toBe("yes");
  });

  it("stores each hero once however often it is played", () => {
    const s = fakeStorage();
    expect(play(s, "a", "a")).toBe(false);
    for (let i = 0; i < 5; i++) expect(play(s, "a")).toBe(false);
    expect(progress(s)).toEqual(["a"]);
    expect(s.data.has(ALL_HEROES_STICKER_KEY)).toBe(false);
  });

  it("does not let unknown ids stand in for a missing hero", () => {
    const s = fakeStorage({ [ALL_HEROES_PLAYED_KEY]: JSON.stringify(["a", "b", "c", "x", "y"]) });
    expect(play(s, "d", "z")).toBe(false);
    expect(s.data.has(ALL_HEROES_STICKER_KEY)).toBe(false);
  });

  it("awards only once", () => {
    const s = fakeStorage();
    expect(play(s, ...ALL)).toBe(true);
    expect(play(s, ...ALL)).toBe(false);
    expect(play(s, "a")).toBe(false);
    expect(s.data.get(ALL_HEROES_STICKER_KEY)).toBe("yes");
  });

  it("stays quiet and keeps the sticker when already earned", () => {
    const s = fakeStorage({ [ALL_HEROES_STICKER_KEY]: "yes" });
    expect(play(s, ...ALL)).toBe(false);
    expect(s.data.get(ALL_HEROES_STICKER_KEY)).toBe("yes");
  });

  it.each(["", "no", "true"])("treats sticker value %j as not earned", (value) => {
    const s = fakeStorage({ [ALL_HEROES_STICKER_KEY]: value });
    expect(play(s, ...ALL)).toBe(true);
    expect(s.data.get(ALL_HEROES_STICKER_KEY)).toBe("yes");
  });

  it("does nothing for a call without heroes", () => {
    const s = fakeStorage();
    expect(play(s)).toBe(false);
    expect(s.data.has(ALL_HEROES_STICKER_KEY)).toBe(false);
  });

  it.each(["", "{", "null", "7", '"abcde"', '{"a":true}'])(
    "treats saved progress %j as empty and replaces it",
    (saved) => {
      const s = fakeStorage({ [ALL_HEROES_PLAYED_KEY]: saved });
      expect(play(s, "e")).toBe(false);
      expect(progress(s)).toEqual(["e"]);
      expect(play(s, "a", "b")).toBe(false);
      expect(play(s, "c", "d")).toBe(true);
    },
  );

  it("returns false without storage", () => {
    expect(play(null, ...ALL)).toBe(false);
  });

  it("returns false without throwing when reads fail", () => {
    const s: StorageLike = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => {},
    };
    expect(play(s, ...ALL)).toBe(false);
  });

  it("returns false without throwing when writes fail", () => {
    const s: StorageLike = {
      getItem: () => null,
      setItem: () => { throw new Error("quota"); },
    };
    expect(play(s, ...ALL)).toBe(false);
  });
});
