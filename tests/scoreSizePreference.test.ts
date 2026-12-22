import { expect, it, vi } from "vitest";
import { initialScoreSize, nextScoreSize, scoreView } from "../src/scoreSize";
import { readScoreSizePreference, writeScoreSizePreference } from "../src/scoreSizePreference";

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
