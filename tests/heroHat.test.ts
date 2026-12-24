import { afterEach, describe, expect, it, vi } from "vitest";
import { CHARACTERS } from "../src/gameplay";
import { HATS, HAT_STORAGE_KEY, drawHeroHat, nextHatIndex, readHatIndex, writeHatIndex } from "../src/extras/heroHat";

const KEY = "goodcat.dressUp.v1";

function fakeStorage(raw?: string) {
  const data = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
  };
}
const saved = (s: ReturnType<typeof fakeStorage>) => JSON.parse(s.data.get(KEY)!);
const blocked = (): never => { throw new Error("blocked"); };

/** Records every canvas call and property write. */
function fakeContext() {
  const log: string[] = [];
  const state: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(state, {
    get: (t, p) => p in t ? t[p] : (...args: unknown[]) => { log.push(`${String(p)}(${args.join()})`); },
    set: (t, p, v) => { log.push(`${String(p)}=${String(v)}`); t[p] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, log };
}
const draw = (hat: number, character = CHARACTERS[0]) => {
  const { ctx, log } = fakeContext();
  drawHeroHat(ctx, character, hat, 100, 200, 1);
  return log;
};
const paints = (log: string[]) => log.filter((e) => /^(fill|stroke|fillRect|strokeRect|fillText)\(/.test(e));

afterEach(() => vi.unstubAllGlobals());

describe("hat choices", () => {
  it("offers no hat and three hats in order, under the shared dress-up key", () => {
    expect(HATS.map((h) => h.name)).toEqual(["None", "Party hat", "Crown", "Flower pot"]);
    expect(HAT_STORAGE_KEY).toBe(KEY);
    const palettes = [["#e63946", "#f4a261"], ["#f4f1de", "#1d3557"], ["#2a9d8f", "#8d5fd3"]];
    palettes.forEach((colors, i) => expect(HATS[i + 1].colors).toEqual(expect.arrayContaining(colors)));
  });

  it("cycles through every choice and wraps back to no hat", () => {
    expect([0, 1, 2, 3].map(nextHatIndex)).toEqual([1, 2, 3, 0]);
    for (const invalid of [-1, 4, 1.5, NaN, Infinity]) expect(nextHatIndex(invalid)).toBe(0);
  });
});

describe("remembered hat", () => {
  it.each([
    undefined, "", "{oops", "null", "7", "[]", "{}", '{"1":null}', '{"1":{"cape":2}}',
    '{"1":{"hat":-1}}', '{"1":{"hat":4}}', '{"1":{"hat":1.5}}', '{"1":{"hat":"2"}}',
  ])("reads no hat from %s", (raw) => {
    expect(readHatIndex(1, fakeStorage(raw))).toBe(0);
  });

  it("round trips each player's choice separately", () => {
    const storage = fakeStorage();
    for (const hat of [1, 2, 3, 0]) {
      writeHatIndex(1, hat, storage);
      writeHatIndex(2, 3 - hat, storage);
      expect([readHatIndex(1, storage), readHatIndex(2, storage)]).toEqual([hat, 3 - hat]);
    }
  });

  it("changes only this player's hat, keeping capes and the other player", () => {
    const storage = fakeStorage('{"1":{"cape":2},"2":{"cape":5,"hat":1}}');
    expect(readHatIndex(1, storage)).toBe(0);
    writeHatIndex(1, 3, storage);
    expect(saved(storage)).toEqual({ "1": { cape: 2, hat: 3 }, "2": { cape: 5, hat: 1 } });
    writeHatIndex(2, 2, storage);
    expect(saved(storage)).toEqual({ "1": { cape: 2, hat: 3 }, "2": { cape: 5, hat: 2 } });
    expect([...storage.data.keys()]).toEqual([KEY]);
  });

  it.each([-1, 4, 1.5, NaN])("saves invalid index %s as no hat", (index) => {
    const storage = fakeStorage('{"1":{"cape":4,"hat":2}}');
    writeHatIndex(1, index, storage);
    expect(saved(storage)["1"]).toEqual({ cape: 4, hat: 0 });
  });

  it.each(["{oops", "null", "7", '{"1":5}'])("recovers from a hand-edited value %s", (raw) => {
    const storage = fakeStorage(raw);
    expect(() => writeHatIndex(1, 2, storage)).not.toThrow();
    expect(readHatIndex(1, storage)).toBe(2);
  });

  it("plays on when storage methods throw", () => {
    expect(readHatIndex(1, { getItem: blocked })).toBe(0);
    expect(() => writeHatIndex(1, 2, { getItem: blocked, setItem: blocked })).not.toThrow();
    expect(() => writeHatIndex(1, 2, { getItem: () => null, setItem: blocked })).not.toThrow();
  });

  it("uses the device's localStorage by default", () => {
    const storage = fakeStorage();
    vi.stubGlobal("localStorage", storage);
    writeHatIndex(2, 3, undefined);
    expect(saved(storage)["2"]).toEqual({ hat: 3 });
    expect(readHatIndex(2)).toBe(3);
  });

  it("plays on when localStorage itself is inaccessible", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: blocked });
    try {
      expect(readHatIndex(1)).toBe(0);
      expect(() => writeHatIndex(1, 2)).not.toThrow();
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});

describe("drawing", () => {
  it("draws nothing for no hat", () => {
    expect(paints(draw(0))).toEqual([]);
  });

  it.each([1, 2, 3])("paints hat %i in its palette", (hat) => {
    const log = draw(hat);
    expect(paints(log).length).toBeGreaterThan(0);
    for (const color of HATS[hat].colors) {
      expect(log.some((e) => e === `fillStyle=${color}` || e === `strokeStyle=${color}`)).toBe(true);
    }
  });

  it("gives every hat its own look", () => {
    expect(new Set([1, 2, 3].map((hat) => draw(hat).join(";"))).size).toBe(3);
  });

  it("never changes a hero, their abilities or who can be chosen", () => {
    const before = structuredClone(CHARACTERS);
    const identities = [...CHARACTERS];
    for (const character of CHARACTERS) {
      const frozen = Object.freeze({ ...character });
      for (const hat of [0, 1, 2, 3]) expect(() => draw(hat, frozen)).not.toThrow();
      for (const hat of [1, 2, 3]) draw(hat, character);
    }
    expect(CHARACTERS).toEqual(before);
    CHARACTERS.forEach((c, i) => expect(c).toBe(identities[i]));
  });
});
