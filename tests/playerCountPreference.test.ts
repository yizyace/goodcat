import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PLAYER_COUNT_STORAGE_KEY,
  readPlayerCountPreference,
  writePlayerCountPreference,
} from "../src/playerCountPreference";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const calls: string[] = [];
  return {
    data,
    calls,
    getItem: (k: string) => { calls.push("get:" + k); return data.has(k) ? data.get(k)! : null; },
    setItem: (k: string, v: string) => { calls.push("set:" + k); data.set(k, v); },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("player count preference", () => {
  it("uses a dedicated key that is not the scoreboard key", () => {
    expect(PLAYER_COUNT_STORAGE_KEY).toBe("goodcat.playerCount");
    expect(PLAYER_COUNT_STORAGE_KEY).not.toBe("goodcat.scoreboard.v1");
  });

  it("defaults to solo on first visit", () => {
    expect(readPlayerCountPreference(fakeStorage())).toBe(1);
  });

  it.each([["1", 1], ["2", 2]])("reads exact value %s", (raw, want) => {
    expect(readPlayerCountPreference(fakeStorage({ [PLAYER_COUNT_STORAGE_KEY]: raw }))).toBe(want);
  });

  it.each(["", "0", "3", "-1", "1.0", " 2", "2 ", "two", "true", "null", "NaN", "[2]", "{\"a\":2}", "02", "1e0"])(
    "malformed value %j defaults to solo",
    (raw) => {
      expect(readPlayerCountPreference(fakeStorage({ [PLAYER_COUNT_STORAGE_KEY]: raw }))).toBe(1);
    },
  );

  it("defaults to solo when getItem throws", () => {
    const s = { getItem: () => { throw new Error("denied"); } };
    expect(readPlayerCountPreference(s)).toBe(1);
  });

  it("defaults to solo and does not throw when localStorage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readPlayerCountPreference()).toBe(1);
    expect(() => writePlayerCountPreference(2)).not.toThrow();
  });

  it("defaults to solo when accessing localStorage throws", () => {
    vi.stubGlobal("localStorage", new Proxy({}, { get() { throw new Error("blocked"); } }));
    expect(readPlayerCountPreference()).toBe(1);
    expect(() => writePlayerCountPreference(2)).not.toThrow();
  });

  it.each([1, 2] as const)("writes String(%i) under the dedicated key and round-trips", (n) => {
    const s = fakeStorage();
    writePlayerCountPreference(n, s);
    expect(s.data.get(PLAYER_COUNT_STORAGE_KEY)).toBe(String(n));
    expect(readPlayerCountPreference(s)).toBe(n);
  });

  it("restores the last confirmed count across overwrites", () => {
    const s = fakeStorage();
    writePlayerCountPreference(2, s);
    writePlayerCountPreference(1, s);
    writePlayerCountPreference(2, s);
    expect(readPlayerCountPreference(s)).toBe(2);
  });

  it("swallows thrown writes", () => {
    const s = { setItem: () => { throw new Error("quota"); } };
    expect(() => writePlayerCountPreference(2, s)).not.toThrow();
  });

  it("uses the default localStorage when no storage is passed", () => {
    const s = fakeStorage();
    vi.stubGlobal("localStorage", s);
    writePlayerCountPreference(2);
    expect(readPlayerCountPreference()).toBe(2);
  });

  it("only touches its own key: scores and other data stay untouched", () => {
    const score = JSON.stringify([{ name: "AAA", score: 100, date: "2026-01-01" }]);
    const s = fakeStorage({ "goodcat.scoreboard.v1": score, other: "x" });
    writePlayerCountPreference(2, s);
    readPlayerCountPreference(s);
    expect(s.data.get("goodcat.scoreboard.v1")).toBe(score);
    expect(s.data.get("other")).toBe("x");
    expect([...s.data.keys()].sort()).toEqual(["goodcat.scoreboard.v1", "other", PLAYER_COUNT_STORAGE_KEY].sort());
    expect(s.calls.every((c) => c.endsWith(":" + PLAYER_COUNT_STORAGE_KEY))).toBe(true);
  });

  it("stores only the bare count, no personal information", () => {
    const s = fakeStorage();
    writePlayerCountPreference(2, s);
    expect([...s.data.values()]).toEqual(["2"]);
  });
});
