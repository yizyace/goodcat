import { expect, it, vi } from "vitest";
import { resolveScoreSize, initialScoreSize, nextScoreSize, scoreView } from "../src/scoreSize";
import { clearScoreSizePreference, readScoreSizePreference, writeScoreSizePreference } from "../src/scoreSizePreference";

const press = {
  key: "g", activePlay: true, editing: false, repeat: false,
  ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
};

function blocked(): never { throw new Error("Storage blocked"); }

it("restores each fresh G choice and preserves unrelated data", () => {
  const unrelated = new Map([
    ["goodcat.soundMuted", "true"],
    ["goodcat.gameplayHelpVisible", "false"],
    ["goodcat.scoreboard.v1", "[123]"],
  ]);
  const data = new Map(unrelated);
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
  };
  const reload = () => readScoreSizePreference(storage) ?? initialScoreSize;
  let size = reload();
  expect(size).toBe("normal");
  for (const expected of ["large", "normal"]) {
    size = nextScoreSize(size, press);
    writeScoreSizePreference(size, storage);
    expect(data).toEqual(new Map(unrelated).set("goodcat.scoreSize", expected));
    size = reload();
    expect(size).toBe(expected);
    expect(scoreView(123, size)).toEqual({ text: "123", large: expected === "large" });
    for (const flags of [{ repeat: true }, { activePlay: false }, { editing: true }, { key: "h" }]) {
      expect(nextScoreSize(size, { ...press, ...flags })).toBe(size);
    }
  }
  expect(storage.setItem).toHaveBeenCalledTimes(2);
});

it.each([null, "", "Large", " large", "normal ", "garbage", '"large"'])(
  "treats %j as absent", value => {
    expect(readScoreSizePreference({ getItem: () => value })).toBeNull();
  });

it("handles a denied localStorage getter", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get: blocked });
  try {
    expect(readScoreSizePreference()).toBeNull();
    writeScoreSizePreference("normal");
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

it("allows a write after a failed read", () => {
  const storage = { getItem: blocked, setItem: vi.fn() };
  expect(readScoreSizePreference(storage)).toBeNull();
  writeScoreSizePreference("large", storage);
  expect(storage.setItem).toHaveBeenCalledWith("goodcat.scoreSize", "large");
});

it.each([true, false])("keeps toggling after failed writes with readable storage %s", readable => {
  const storage = { getItem: readable ? () => "large" : blocked, setItem: blocked };
  const saved = readScoreSizePreference(storage);
  expect(saved).toBe(readable ? "large" : null);
  let size = saved ?? initialScoreSize;
  for (const expected of readable ? ["normal", "large"] : ["large", "normal"]) {
    size = nextScoreSize(size, press);
    writeScoreSizePreference(size, storage);
    expect(size).toBe(expected);
    expect(readScoreSizePreference(storage)).toBe(saved);
  }
});

it.each([320, 390, 700, 701, 1280])("keeps automatic sizing until a fresh G at %i", width => {
  const automatic = width <= 700 ? "large" : "normal";
  const rotated = width <= 700 ? 844 : 390;
  for (const getItem of [() => null, () => "invalid", blocked]) {
    const storage = { getItem, setItem: vi.fn() };
    const current = resolveScoreSize(readScoreSizePreference(storage), width);
    expect(current).toBe(automatic);
    expect(nextScoreSize(current, { ...press, repeat: true })).toBe(current);
    expect(storage.setItem).not.toHaveBeenCalled();
  }

  const data = new Map([["sound", "on"]]);
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
  const reload = (w: number) => resolveScoreSize(readScoreSizePreference(storage), w);
  for (const expected of [automatic === "large" ? "normal" : "large", automatic]) {
    const selected = nextScoreSize(reload(width), press);
    writeScoreSizePreference(selected, storage);
    expect(reload(width)).toBe(expected);
    expect(reload(rotated)).toBe(expected);
  }
  clearScoreSizePreference(storage);
  expect(data).toEqual(new Map([["sound", "on"]]));
  expect(reload(width)).toBe(automatic);
  expect(reload(rotated)).not.toBe(automatic);
  expect(reload(width)).toBe(automatic);
});

it("tolerates failed removal and allows another manual choice", () => {
  clearScoreSizePreference({ removeItem: blocked });
  expect(nextScoreSize(resolveScoreSize(null, 390), press)).toBe("normal");
});
