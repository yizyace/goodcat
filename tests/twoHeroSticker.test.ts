import { describe, expect, it } from "vitest";
import {
  TWO_HERO_STICKER_DURATION_MS,
  TWO_HERO_STICKER_INK,
  TWO_HERO_STICKER_KEY,
  TWO_HERO_STICKER_MESSAGE,
  TWO_HERO_STICKER_NAME,
  TWO_HERO_STICKER_TEXT,
  awardTwoHeroSticker,
} from "../src/extras/twoHeroSticker";

const KEY = "goodcat.sticker.02";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: string[] = [];
  return {
    data,
    writes,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      writes.push(key);
      data.set(key, value);
    },
  };
}

const fail = (): never => {
  throw new Error("blocked");
};

describe("two-hero sticker values", () => {
  it("uses the approved key, ink, text size and duration", () => {
    expect(TWO_HERO_STICKER_KEY).toBe(KEY);
    expect(TWO_HERO_STICKER_INK).toBe("#ffffff");
    expect(TWO_HERO_STICKER_TEXT).toBe("18 px");
    expect(TWO_HERO_STICKER_DURATION_MS).toBe(4000);
  });

  it("has its own name of two or three words, letters only, at most 18 characters", () => {
    expect(TWO_HERO_STICKER_NAME).toMatch(/^[A-Za-z]+( [A-Za-z]+){1,2}$/);
    expect(TWO_HERO_STICKER_NAME.length).toBeLessThanOrEqual(18);
    expect(TWO_HERO_STICKER_NAME).not.toBe("Rescue Star");
  });

  it("builds the message from the name", () => {
    expect(TWO_HERO_STICKER_MESSAGE).toBe(`New sticker: ${TWO_HERO_STICKER_NAME}`);
  });
});

describe("awardTwoHeroSticker", () => {
  it("awards the first two-player start and remembers it", () => {
    const storage = fakeStorage();
    expect(awardTwoHeroSticker(2, storage)).toBe(true);
    expect(storage.data.get(KEY)).toBe("yes");
  });

  it("does not award or rewrite on later two-player starts", () => {
    const storage = fakeStorage();
    awardTwoHeroSticker(2, storage);
    expect(awardTwoHeroSticker(2, storage)).toBe(false);
    expect(awardTwoHeroSticker(2, storage)).toBe(false);
    expect(storage.writes).toEqual([KEY]);
  });

  it("respects a sticker remembered from an earlier visit", () => {
    const storage = fakeStorage({ [KEY]: "yes" });
    expect(awardTwoHeroSticker(2, storage)).toBe(false);
    expect(storage.writes).toEqual([]);
  });

  it("does not award or write for a one-player game", () => {
    const storage = fakeStorage();
    expect(awardTwoHeroSticker(1, storage)).toBe(false);
    expect(storage.writes).toEqual([]);
    expect(storage.data.size).toBe(0);
  });

  it("still awards a two-player game after one-player games", () => {
    const storage = fakeStorage();
    awardTwoHeroSticker(1, storage);
    awardTwoHeroSticker(1, storage);
    expect(awardTwoHeroSticker(2, storage)).toBe(true);
  });

  it.each(["", "YES", "Yes", " yes", "yes ", "true", "1", "no", '"yes"'])(
    "treats the stored value %j as not earned",
    (value) => {
      const storage = fakeStorage({ [KEY]: value });
      expect(awardTwoHeroSticker(2, storage)).toBe(true);
      expect(storage.data.get(KEY)).toBe("yes");
    },
  );

  it("ignores and preserves the scoreboard and other stickers", () => {
    const others = {
      "goodcat.scoreboard.v1": '[{"name":"AAA","score":100}]',
      "goodcat.sticker.01": "yes",
    };
    const storage = fakeStorage(others);
    expect(awardTwoHeroSticker(2, storage)).toBe(true);
    expect(Object.fromEntries(storage.data)).toEqual({ ...others, [KEY]: "yes" });
    expect(storage.writes).toEqual([KEY]);
  });

  it("still awards, without throwing, when reading fails", () => {
    const storage = { getItem: fail, setItem: () => {} };
    expect(awardTwoHeroSticker(2, storage)).toBe(true);
  });

  it("still awards, without throwing, when writing fails", () => {
    const storage = { getItem: () => null, setItem: fail };
    expect(awardTwoHeroSticker(2, storage)).toBe(true);
  });

  it("still awards, without throwing, when storage is fully blocked", () => {
    expect(awardTwoHeroSticker(2, { getItem: fail, setItem: fail })).toBe(true);
    expect(awardTwoHeroSticker(1, { getItem: fail, setItem: fail })).toBe(false);
  });

  it("does not throw when no storage is passed", () => {
    expect(() => awardTwoHeroSticker(2)).not.toThrow();
    expect(awardTwoHeroSticker(1)).toBe(false);
  });
});
