import { afterEach, describe, expect, it, vi } from "vitest";
import { readTitleBestScores } from "../src/titleBestScores";

const KEY = "goodcat.scoreboard.v1";
const EMPTY = { p1: null, p2: null };

const entry = (score: unknown, name = "AAA") => ({ name, score, date: "2026-01-01" });
const board = (p1: unknown[], p2: unknown[]) =>
  JSON.stringify({ p1: p1.map((s) => entry(s)), p2: p2.map((s) => entry(s)) });

/** In-memory store that records every access, so a read can be proven to change nothing. */
function fakeStorage(initial: string | null) {
  const data = new Map<string, string>([["unrelated", "sentinel"]]);
  if (initial !== null) data.set(KEY, initial);
  const store = {
    data,
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void data.set(k, v)),
    removeItem: vi.fn((k: string) => void data.delete(k)),
    clear: vi.fn(() => data.clear()),
  };
  return store;
}

/** Reads once and asserts the read-only, single-access contract. */
function readChecked(store: ReturnType<typeof fakeStorage>) {
  const before = [...store.data.entries()];
  store.getItem.mockClear();
  const result = readTitleBestScores(store);
  expect(store.getItem.mock.calls).toEqual([[KEY]]);
  expect(store.setItem).not.toHaveBeenCalled();
  expect(store.removeItem).not.toHaveBeenCalled();
  expect(store.clear).not.toHaveBeenCalled();
  expect([...store.data.entries()]).toEqual(before);
  return result;
}

const read = (raw: string | null) => readChecked(fakeStorage(raw));

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
function defineStorage(descriptor: PropertyDescriptor) {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, ...descriptor });
}

afterEach(() => {
  if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

describe("best score per mode", () => {
  it("returns each mode's maximum from its own list, even when unsorted", () => {
    expect(read(board([8000, 12500], [9000, 34200]))).toEqual({ p1: 12500, p2: 34200 });
    expect(read(board([12500, 8000], [34200, 9000]))).toEqual({ p1: 12500, p2: 34200 });
    expect(read(board([100, 900, 300], [700, 50, 600]))).toEqual({ p1: 900, p2: 700 });
  });

  it("does not mix the lists when one-player is the higher mode", () => {
    expect(read(board([50000], [10]))).toEqual({ p1: 50000, p2: 10 });
  });

  it("handles tied scores", () => {
    expect(read(board([500, 500], [700, 700]))).toEqual({ p1: 500, p2: 700 });
  });

  it("keeps zero distinct from no score", () => {
    expect(read(board([0], []))).toEqual({ p1: 0, p2: null });
    expect(read(board([], [0]))).toEqual({ p1: null, p2: 0 });
    expect(read(board([0, 0], [0]))).toEqual({ p1: 0, p2: 0 });
  });

  it("returns the raw number, not a formatted string", () => {
    expect(read(board([1234567], []))).toEqual({ p1: 1234567, p2: null });
  });

  it("reads scores without depending on name or date", () => {
    expect(read(JSON.stringify({ p1: [{ score: 40 }], p2: [{ score: 60, name: 1, date: null }] })))
      .toEqual({ p1: 40, p2: 60 });
  });
});

describe("empty and missing data", () => {
  it.each([
    ["absent key", null],
    ["empty string", ""],
    ["empty object", "{}"],
    ["both lists empty", board([], [])],
  ])("%s gives no scores", (_label, raw) => {
    expect(read(raw)).toEqual(EMPTY);
  });

  it("keeps the populated mode when the other list is missing", () => {
    expect(read(JSON.stringify({ p1: [entry(10)] }))).toEqual({ p1: 10, p2: null });
    expect(read(JSON.stringify({ p2: [entry(20)] }))).toEqual({ p1: null, p2: 20 });
  });

  it.each([null, 5, "90", true, {}, { 0: { score: 90 }, length: 1 }])(
    "a non-array list %j empties only its own mode",
    (bad) => {
      expect(read(JSON.stringify({ p1: bad, p2: [entry(20)] }))).toEqual({ p1: null, p2: 20 });
      expect(read(JSON.stringify({ p1: [entry(10)], p2: bad }))).toEqual({ p1: 10, p2: null });
    },
  );
});

describe("invalid data", () => {
  it.each(["{", "not json", "[1,", "undefined", "NaN"])("bad JSON %j gives no scores", (raw) => {
    expect(read(raw)).toEqual(EMPTY);
  });

  it.each(["null", "0", "42", "true", '"text"', "[]", '[{"score":5}]'])(
    "non-object root %s gives no scores",
    (raw) => {
      expect(read(raw)).toEqual(EMPTY);
    },
  );

  const invalid = [
    "null", "7", '"9999"', "true", "[]", "{}",
    '{"score":null}', '{"score":"9999"}', '{"score":true}', '{"score":[9999]}',
    '{"score":-1}', '{"score":10.5}', '{"score":1e400}', '{"score":-1e400}',
    '{"score":9007199254740992}',
  ];

  it.each(invalid)("skips invalid entry %s beside a valid one", (bad) => {
    const raw = `{"p1":[${bad},{"score":3}],"p2":[{"score":4},${bad}]}`;
    expect(read(raw)).toEqual({ p1: 3, p2: 4 });
  });

  it("gives null for a wholly invalid list and keeps its sibling", () => {
    const all = invalid.join(",");
    expect(read(`{"p1":[${all}],"p2":[{"score":4}]}`)).toEqual({ p1: null, p2: 4 });
    expect(read(`{"p1":[{"score":3}],"p2":[${all}]}`)).toEqual({ p1: 3, p2: null });
  });

  it("accepts the largest safe integer", () => {
    expect(read(board([Number.MAX_SAFE_INTEGER], []))).toEqual({ p1: Number.MAX_SAFE_INTEGER, p2: null });
  });
});

describe("fresh snapshot on every call", () => {
  it.each([
    ["p1", "p2"],
    ["p2", "p1"],
  ] as const)("a new best in %s updates only that mode and a lower score does not replace it", (mode, other) => {
    const scores = { p1: [8000], p2: [9000] };
    const store = fakeStorage(board(scores.p1, scores.p2));
    const first = readChecked(store);
    expect(first).toEqual({ p1: 8000, p2: 9000 });

    scores[mode].push(50000);
    store.data.set(KEY, board(scores.p1, scores.p2));
    const second = readChecked(store);
    expect(second[mode]).toBe(50000);
    expect(second[other]).toBe(first[other]);

    scores[mode].push(100);
    store.data.set(KEY, board(scores.p1, scores.p2));
    expect(readChecked(store)).toEqual(second);
    expect(first).toEqual({ p1: 8000, p2: 9000 });
  });

  it("does not hand out a shared empty result", () => {
    const a = read(null);
    a.p1 = 99;
    expect(read(null)).toEqual(EMPTY);
  });
});

describe("unavailable storage", () => {
  it("survives a throwing reader without writing", () => {
    const store = fakeStorage(board([1], [2]));
    store.getItem.mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readChecked(store)).toEqual(EMPTY);
  });

  it("reads the default localStorage once when no reader is passed", () => {
    const store = fakeStorage(board([11], [22]));
    defineStorage({ value: store, writable: true });
    expect(readTitleBestScores()).toEqual({ p1: 11, p2: 22 });
    expect(store.getItem.mock.calls).toEqual([[KEY]]);
    expect(store.setItem).not.toHaveBeenCalled();
    expect(store.removeItem).not.toHaveBeenCalled();
    expect(store.clear).not.toHaveBeenCalled();
  });

  it("gives no scores when localStorage is undefined", () => {
    defineStorage({ value: undefined, writable: true });
    expect(readTitleBestScores()).toEqual(EMPTY);
  });

  it("gives no scores when accessing the localStorage property throws", () => {
    const get = vi.fn(() => {
      throw new Error("SecurityError");
    });
    defineStorage({ get });
    expect(readTitleBestScores()).toEqual(EMPTY);
    expect(get).toHaveBeenCalled();
  });

  it("does not touch storage when the module is imported", async () => {
    const get = vi.fn(() => undefined);
    defineStorage({ get });
    vi.resetModules();
    await import("../src/titleBestScores");
    expect(get).not.toHaveBeenCalled();
  });
});
