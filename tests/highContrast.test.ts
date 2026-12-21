import { describe, expect, it, vi } from "vitest";
import {
  HIGH_CONTRAST_STORAGE_KEY,
  createHighContrastPreference,
  readHighContrast,
  type HighContrastScreen,
} from "../src/highContrast";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => { data.set(k, v); },
  };
}
const denied = {
  getItem: () => { throw new Error("denied"); },
  setItem: () => { throw new Error("denied"); },
};
function key(k: string, extra: Record<string, unknown> = {}) {
  return { key: k, repeat: false, target: null, ...extra } as any;
}
const V = () => key("v");
const ACTIVE: HighContrastScreen[] = ["title", "picker", "playing", "paused"];

describe("storage key and reads", () => {
  it("uses the contract key", () => {
    expect(HIGH_CONTRAST_STORAGE_KEY).toBe("goodcat.highContrast");
  });
  it("defaults false when absent, malformed or storage missing", () => {
    expect(readHighContrast(fakeStorage())).toBe(false);
    expect(readHighContrast()).toBe(false);
    for (const v of ["", "1", "TRUE", "yes", "null", "{}", " true"]) {
      expect(readHighContrast(fakeStorage({ [HIGH_CONTRAST_STORAGE_KEY]: v }))).toBe(false);
    }
  });
  it("reads exact strings", () => {
    expect(readHighContrast(fakeStorage({ [HIGH_CONTRAST_STORAGE_KEY]: "true" }))).toBe(true);
    expect(readHighContrast(fakeStorage({ [HIGH_CONTRAST_STORAGE_KEY]: "false" }))).toBe(false);
  });
  it("does not throw when storage throws", () => {
    expect(readHighContrast(denied)).toBe(false);
  });
});

describe("createHighContrastPreference", () => {
  it("defaults off and loads stored value", () => {
    expect(createHighContrastPreference(fakeStorage()).enabled).toBe(false);
    expect(createHighContrastPreference(fakeStorage({ [HIGH_CONTRAST_STORAGE_KEY]: "true" })).enabled).toBe(true);
  });
  it("explicit initial argument overrides stored values", () => {
    const on = fakeStorage({ [HIGH_CONTRAST_STORAGE_KEY]: "true" });
    expect(createHighContrastPreference(on, false).enabled).toBe(false);
    const off = fakeStorage({ [HIGH_CONTRAST_STORAGE_KEY]: "false" });
    expect(createHighContrastPreference(off, true).enabled).toBe(true);
  });
  it("toggles on every active screen and persists", () => {
    for (const screen of ACTIVE) {
      const s = fakeStorage();
      const p = createHighContrastPreference(s);
      expect(p.toggle(screen, V())).toBe(true);
      expect(p.enabled).toBe(true);
      expect(s.data.get(HIGH_CONTRAST_STORAGE_KEY)).toBe("true");
      expect(p.toggle(screen, key("V"))).toBe(true);
      expect(p.enabled).toBe(false);
      expect(s.data.get(HIGH_CONTRAST_STORAGE_KEY)).toBe("false");
    }
  });
  it("persists across reload", () => {
    const s = fakeStorage();
    createHighContrastPreference(s).toggle("title", V());
    expect(createHighContrastPreference(s).enabled).toBe(true);
  });
  it("accepts toggle without event? does not crash", () => {
    const p = createHighContrastPreference(fakeStorage());
    expect(() => p.toggle("title")).not.toThrow();
  });
  it("ignores repeats", () => {
    const p = createHighContrastPreference(fakeStorage());
    expect(p.toggle("title", key("v", { repeat: true }))).toBe(false);
    expect(p.enabled).toBe(false);
  });
  it("ignores non-V keys (a missing key is not a V press)", () => {
    const p = createHighContrastPreference(fakeStorage());
    for (const k of ["b", "Enter", " ", "ArrowLeft", "vv", "", undefined]) {
      expect(p.toggle("title", key(k as any))).toBe(false);
    }
    expect(p.toggle("title", {} as any)).toBe(false);
    expect(p.enabled).toBe(false);
  });
  it("ignores unsupported screens", () => {
    const p = createHighContrastPreference(fakeStorage());
    expect(p.toggle("other", V())).toBe(false);
    expect(p.enabled).toBe(false);
  });
  it("ignores editing targets", () => {
    const p = createHighContrastPreference(fakeStorage());
    for (const t of [
      { tagName: "INPUT" }, { tagName: "TEXTAREA" }, { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
    ]) {
      expect(p.toggle("title", key("v", { target: t }))).toBe(false);
    }
    expect(p.enabled).toBe(false);
    expect(p.toggle("title", key("v", { target: { tagName: "DIV", isContentEditable: false } }))).toBe(true);
  });
  it("is safe with missing and throwing storage", () => {
    for (const st of [undefined, denied]) {
      const p = createHighContrastPreference(st as any);
      expect(p.enabled).toBe(false);
      expect(p.toggle("playing", V())).toBe(true);
      expect(p.enabled).toBe(true);
    }
  });
  it("notifies subscribers once per change and unsubscribes", () => {
    const p = createHighContrastPreference(fakeStorage());
    const fn = vi.fn();
    const off = p.subscribe(fn);
    p.toggle("title", V());
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith(true);
    p.toggle("title", key("v", { repeat: true }));
    p.toggle("other", V());
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    p.toggle("title", V());
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
