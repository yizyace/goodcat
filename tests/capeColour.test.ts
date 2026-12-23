import { describe, expect, it } from "vitest";
import {
  CAPE_COLOURS,
  CAPE_COLOUR_STORAGE_KEY,
  getCapeColour,
  nextCapeColourIndex,
  readCapeColourIndex,
  writeCapeColourIndex,
} from "../src/extras/capeColour";
import { CHARACTERS } from "../src/gameplay";

const KEY = "goodcat.dressUp.v1";
const COLOURS = [
  { name: "Ruby", value: "#c62828" },
  { name: "Ocean", value: "#1565c0" },
  { name: "Forest", value: "#2e7d32" },
  { name: "Amber", value: "#ef6c00" },
  { name: "Violet", value: "#6a1b9a" },
  { name: "Teal", value: "#00838f" },
];
const INVALID = [-1, 7, 1.5, Number.NaN, Number.POSITIVE_INFINITY];

function fakeStorage(raw?: string) {
  const data = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

const saved = (storage: ReturnType<typeof fakeStorage>) => JSON.parse(storage.data.get(KEY)!);
const blocked = (): never => { throw new Error("storage blocked"); };

describe("cape colour choices", () => {
  it("offers the six approved colours in order", () => {
    expect(CAPE_COLOURS).toEqual(COLOURS);
    expect(CAPE_COLOUR_STORAGE_KEY).toBe(KEY);
  });

  it("offers only colours that no hero already wears", () => {
    const own = CHARACTERS.map((hero) => hero.cape);
    for (const colour of CAPE_COLOURS) expect(own).not.toContain(colour.value);
  });

  it("cycles from the own cape through all six and back", () => {
    const seen: number[] = [];
    let index = 0;
    for (let press = 0; press < 7; press++) seen.push((index = nextCapeColourIndex(index)));
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it.each(INVALID)("treats invalid index %s as the own cape when cycling", (index) => {
    expect(nextCapeColourIndex(index)).toBe(1);
  });
});

describe.each(CHARACTERS)("dressing $name", (hero) => {
  it("keeps the hero's own cape at 0", () => {
    const dressed = getCapeColour(hero, 0);
    expect(dressed).toEqual(hero);
    expect(dressed).not.toBe(hero);
  });

  it("changes only the cape of a copy", () => {
    const before = { ...hero };
    COLOURS.forEach((colour, offset) => {
      const dressed = getCapeColour(hero, offset + 1);
      expect(dressed).not.toBe(hero);
      expect(dressed).toEqual({ ...before, cape: colour.value });
    });
    expect(hero).toEqual(before);
  });

  it.each(INVALID)("falls back to the own cape for index %s", (index) => {
    expect(getCapeColour(hero, index)).toEqual(hero);
  });
});

describe("remembering cape colours", () => {
  it("restores each player's choice independently", () => {
    const storage = fakeStorage();
    writeCapeColourIndex(storage, 1, 2);
    writeCapeColourIndex(storage, 2, 5);
    expect([...storage.data.keys()]).toEqual([KEY]);
    expect(saved(storage)).toEqual({ "1": { cape: 2, hat: 0 }, "2": { cape: 5, hat: 0 } });

    const reloaded = fakeStorage(storage.data.get(KEY));
    expect(readCapeColourIndex(reloaded, 1)).toBe(2);
    expect(readCapeColourIndex(reloaded, 2)).toBe(5);

    writeCapeColourIndex(reloaded, 1, 0);
    expect(readCapeColourIndex(reloaded, 1)).toBe(0);
    expect(readCapeColourIndex(reloaded, 2)).toBe(5);
  });

  it("keeps both players' hats and the other player's cape", () => {
    const storage = fakeStorage(JSON.stringify({ "1": { cape: 1, hat: 3 }, "2": { cape: 4, hat: 2 } }));
    writeCapeColourIndex(storage, 1, 6);
    expect(saved(storage)).toEqual({ "1": { cape: 6, hat: 3 }, "2": { cape: 4, hat: 2 } });
    writeCapeColourIndex(storage, 2, 1);
    expect(saved(storage)).toEqual({ "1": { cape: 6, hat: 3 }, "2": { cape: 1, hat: 2 } });
  });

  it("uses the own cape when nothing is saved", () => {
    expect(readCapeColourIndex(fakeStorage(), 1)).toBe(0);
    expect(readCapeColourIndex(fakeStorage(), 2)).toBe(0);
  });

  it.each([
    "", "not json", "{", "null", "3", '"3"', "[]", "{}",
    '{"1":null}', '{"1":3}', '{"1":{"hat":1}}',
    '{"1":{"cape":"3","hat":0}}', '{"1":{"cape":-1,"hat":0}}',
    '{"1":{"cape":7,"hat":0}}', '{"1":{"cape":2.5,"hat":0}}',
  ])("reads unusable data %j as the own cape", (raw) => {
    expect(readCapeColourIndex(fakeStorage(raw), 1)).toBe(0);
  });

  it.each(["not json", "null", "3"])("replaces unusable data %j on the next choice", (raw) => {
    const storage = fakeStorage(raw);
    writeCapeColourIndex(storage, 1, 3);
    expect(readCapeColourIndex(storage, 1)).toBe(3);
  });

  it.each(INVALID)("does not save invalid index %s", (index) => {
    const raw = JSON.stringify({ "1": { cape: 2, hat: 1 } });
    const storage = fakeStorage(raw);
    writeCapeColourIndex(storage, 1, index);
    expect(storage.data.get(KEY)).toBe(raw);
  });

  it.each([null, undefined])("plays on when storage is %s", (storage) => {
    expect(readCapeColourIndex(storage, 1)).toBe(0);
    expect(() => writeCapeColourIndex(storage, 1, 2)).not.toThrow();
  });

  it("plays on when reading or writing throws", () => {
    expect(readCapeColourIndex({ getItem: blocked }, 1)).toBe(0);
    expect(() => writeCapeColourIndex({ getItem: blocked, setItem: blocked }, 1, 2)).not.toThrow();
    expect(() => writeCapeColourIndex({ getItem: () => null, setItem: blocked }, 1, 2)).not.toThrow();
  });
});
