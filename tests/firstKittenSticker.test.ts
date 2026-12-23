import { describe, expect, it } from "vitest";
import {
  FIRST_KITTEN_STICKER_DURATION_MS,
  FIRST_KITTEN_STICKER_INK,
  FIRST_KITTEN_STICKER_KEY,
  FIRST_KITTEN_STICKER_MESSAGE,
  FIRST_KITTEN_STICKER_NAME,
  FIRST_KITTEN_STICKER_TEXT,
  awardFirstKittenSticker,
} from "../src/extras/firstKittenSticker";

const KEY = "goodcat.sticker.01";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: [string, string][] = [];
  return {
    data,
    writes,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      writes.push([k, v]);
      data.set(k, v);
    },
  };
}

describe("first kitten sticker", () => {
  it("uses the planned values", () => {
    expect(FIRST_KITTEN_STICKER_KEY).toBe(KEY);
    expect(FIRST_KITTEN_STICKER_NAME).toBe("Rescue Star");
    expect(FIRST_KITTEN_STICKER_MESSAGE).toBe("New sticker: Rescue Star");
    expect(FIRST_KITTEN_STICKER_INK).toBe("#172033");
    expect(FIRST_KITTEN_STICKER_TEXT).toBe("18px");
    expect(FIRST_KITTEN_STICKER_DURATION_MS).toBe(4000);
  });

  it("awards on a fresh device and stores exactly yes", () => {
    const s = fakeStorage();
    expect(awardFirstKittenSticker(s)).toBe(true);
    expect(s.writes).toEqual([[KEY, "yes"]]);
  });

  it("does not award or write again on later rescues", () => {
    const s = fakeStorage();
    awardFirstKittenSticker(s);
    expect([1, 2, 3].map(() => awardFirstKittenSticker(s))).toEqual([false, false, false]);
    expect(s.writes).toHaveLength(1);
  });

  it("is remembered after a reload", () => {
    const first = fakeStorage();
    awardFirstKittenSticker(first);
    const reloaded = fakeStorage(Object.fromEntries(first.data));
    expect(awardFirstKittenSticker(reloaded)).toBe(false);
    expect(reloaded.writes).toEqual([]);
  });

  it.each(["", "no", "YES", " yes", "yes ", "true", "1", '"yes"'])(
    "treats the edited value %j as not earned",
    (value) => {
      const s = fakeStorage({ [KEY]: value });
      expect(awardFirstKittenSticker(s)).toBe(true);
      expect(s.data.get(KEY)).toBe("yes");
    },
  );

  it("returns false without writing when reading throws", () => {
    const s = fakeStorage();
    s.getItem = () => {
      throw new Error("blocked");
    };
    expect(awardFirstKittenSticker(s)).toBe(false);
    expect(s.writes).toEqual([]);
  });

  it("returns false when writing throws, and can award once storage works", () => {
    const s = fakeStorage();
    const working = s.setItem;
    s.setItem = () => {
      throw new Error("quota");
    };
    expect(awardFirstKittenSticker(s)).toBe(false);
    s.setItem = working;
    expect(awardFirstKittenSticker(s)).toBe(true);
    expect(s.data.get(KEY)).toBe("yes");
  });

  it("leaves unrelated keys alone", () => {
    const other = { "goodcat.scoreboard.v1": "[]", "goodcat.playerCount": "2" };
    const s = fakeStorage(other);
    awardFirstKittenSticker(s);
    awardFirstKittenSticker(s);
    expect(Object.fromEntries(s.data)).toEqual({ ...other, [KEY]: "yes" });
  });
});
