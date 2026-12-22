import { expect, it, vi } from "vitest";
import {
  clearScoreSizePreference as clear,
  SCORE_SIZE_STORAGE_KEY as key,
  readScoreSizePreference as read,
  writeScoreSizePreference as write,
} from "../src/scoreSizePreference";

it("replaces only the score size in either direction", () => {
  const data = new Map([["sound", "off"]]);
  const storage = {
    getItem: vi.fn((name: string) => data.get(name) ?? null),
    setItem: vi.fn((name: string, value: string) => { data.set(name, value); }),
  };
  expect(key).toBe("goodcat.scoreSize");
  expect(read(storage)).toBeNull();
  for (const size of ["large", "normal", "large"] as const) {
    write(size, storage);
    expect(data).toEqual(new Map([["sound", "off"], [key, size]]));
    expect(read(storage)).toBe(size);
  }
  expect(storage.setItem).toHaveBeenCalledTimes(3);
});

it.each(["", "Large", "normal ", "{", '"large"', "small"])("ignores %j", value => {
  expect(read({ getItem: () => value })).toBeNull();
});

function denied(): never { throw new Error("blocked"); }

it("tolerates failed operations", () => {
  expect(read({ getItem: denied })).toBeNull();
  expect(() => write("large", { setItem: denied })).not.toThrow();
});

it("guards both missing storage and a throwing localStorage getter", () => {
  vi.stubGlobal("localStorage", undefined);
  try {
    expect(read()).toBeNull();
    write("normal");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: denied });
    expect(read()).toBeNull();
    write("large");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("clears only the score choice and tolerates denied removal", () => {
  const data = new Map([[key, "large"], ["sound", "off"]]);
  clear({ removeItem: name => data.delete(name) });
  expect(read({ getItem: name => data.get(name) ?? null })).toBeNull();
  expect([...data]).toEqual([["sound", "off"]]);
  expect(() => clear({ removeItem() { throw new Error("blocked"); } })).not.toThrow();
});
