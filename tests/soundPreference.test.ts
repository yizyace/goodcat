import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SOUND_MUTED_STORAGE_KEY,
  readSoundMutedPreference,
  writeSoundMutedPreference,
} from "../src/soundPreference";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => { data.set(k, v); },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("sound mute preference storage", () => {
  it("uses the dedicated key", () => {
    expect(SOUND_MUTED_STORAGE_KEY).toBe("goodcat.soundMuted");
  });

  it("defaults to sound on when nothing is stored", () => {
    expect(readSoundMutedPreference(fakeStorage())).toBe(false);
  });

  it("round-trips true and false as exact strings", () => {
    const s = fakeStorage();
    writeSoundMutedPreference(true, s);
    expect(s.data.get(SOUND_MUTED_STORAGE_KEY)).toBe("true");
    expect(readSoundMutedPreference(s)).toBe(true);
    writeSoundMutedPreference(false, s);
    expect(s.data.get(SOUND_MUTED_STORAGE_KEY)).toBe("false");
    expect(readSoundMutedPreference(s)).toBe(false);
  });

  it.each(["", "1", "yes", "TRUE", "null", "{", "[true]"])("treats malformed %j as sound on", (v) => {
    expect(readSoundMutedPreference(fakeStorage({ [SOUND_MUTED_STORAGE_KEY]: v }))).toBe(false);
  });

  it("handles throwing storage safely", () => {
    const bad = {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("quota"); },
    };
    expect(readSoundMutedPreference(bad)).toBe(false);
    expect(() => writeSoundMutedPreference(true, bad)).not.toThrow();
  });

  it("handles inaccessible global localStorage", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readSoundMutedPreference()).toBe(false);
    expect(() => writeSoundMutedPreference(true)).not.toThrow();
  });

  it("only touches its own key, preserving player count and scores", () => {
    const s = fakeStorage({ "goodcat.playerCount": "2", "goodcat.scoreboard.v1": "[1,2]" });
    writeSoundMutedPreference(true, s);
    expect([...s.data.keys()].sort()).toEqual(
      ["goodcat.playerCount", "goodcat.scoreboard.v1", SOUND_MUTED_STORAGE_KEY].sort(),
    );
    expect(s.data.get("goodcat.playerCount")).toBe("2");
    expect(s.data.get("goodcat.scoreboard.v1")).toBe("[1,2]");
  });
});
