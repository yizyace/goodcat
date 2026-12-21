import { describe, expect, it } from "vitest";
import {
  HELP_STORAGE_KEY,
  readHelpPreference,
  shouldToggleHelp,
  writeHelpPreference,
  type HelpInput,
} from "../src/helpPreference";

const base: HelpInput = {
  key: "h",
  repeat: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  activePlay: true,
};
const store = (v: string | null) => ({ getItem: (k: string) => (k === HELP_STORAGE_KEY ? v : null) });
const blocked = () => {
  throw new Error("blocked");
};

describe("help preference storage", () => {
  it("uses the exact storage key", () => {
    expect(HELP_STORAGE_KEY).toBe("goodcat.gameplayHelpVisible");
  });
  it("defaults to visible when missing, malformed or unavailable", () => {
    expect(readHelpPreference(store(null))).toEqual({ visible: true });
    expect(readHelpPreference(store("banana"))).toEqual({ visible: true });
    expect(readHelpPreference(store(""))).toEqual({ visible: true });
    expect(readHelpPreference({ getItem: blocked })).toEqual({ visible: true });
    expect(readHelpPreference(undefined)).toEqual({ visible: true });
  });
  it("reads valid persisted values", () => {
    expect(readHelpPreference(store("true"))).toEqual({ visible: true });
    expect(readHelpPreference(store("false"))).toEqual({ visible: false });
  });
  it("writes true/false strings under the key", () => {
    const calls: [string, string][] = [];
    const s = { setItem: (k: string, v: string) => void calls.push([k, v]) };
    writeHelpPreference({ visible: false }, s);
    writeHelpPreference({ visible: true }, s);
    expect(calls).toEqual([
      [HELP_STORAGE_KEY, "false"],
      [HELP_STORAGE_KEY, "true"],
    ]);
  });
  it("swallows blocked storage on write", () => {
    expect(() => writeHelpPreference({ visible: false }, { setItem: blocked })).not.toThrow();
  });
  it("round-trips through a storage object", () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    writeHelpPreference({ visible: false }, s);
    expect(readHelpPreference(s)).toEqual({ visible: false });
  });
});

describe("shouldToggleHelp", () => {
  it("toggles for h and H during active play", () => {
    expect(shouldToggleHelp(base)).toBe(true);
    expect(shouldToggleHelp({ ...base, key: "H" })).toBe(true);
  });
  it("ignores repeats and inactive play", () => {
    expect(shouldToggleHelp({ ...base, repeat: true })).toBe(false);
    expect(shouldToggleHelp({ ...base, activePlay: false })).toBe(false);
  });
  it.each(["ctrlKey", "metaKey", "altKey", "shiftKey"] as const)("ignores %s", (m) => {
    expect(shouldToggleHelp({ ...base, [m]: true })).toBe(false);
  });
  it.each(["a", "w", " ", "Escape", "Enter", "p", "hh", ""])("ignores key %j", (key) => {
    expect(shouldToggleHelp({ ...base, key })).toBe(false);
  });
  it("does not mutate input", () => {
    const i = { ...base };
    shouldToggleHelp(i);
    expect(i).toEqual(base);
  });
});
