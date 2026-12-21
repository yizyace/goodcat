import { describe, expect, it, vi } from "vitest";
import {
  LOW_FLASH_STORAGE_KEY,
  createLowFlashPreference,
  readLowFlash,
} from "../src/lowFlash";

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
  return { key: k, repeat: false, target: null, ...extra } as unknown as KeyboardEvent;
}
function target(tagName: string, extra: Record<string, unknown> = {}) {
  return { tagName, isContentEditable: false, ...extra };
}
function bus() {
  const events: any[] = [];
  return { events, dispatchEvent: (e: any) => { events.push(e); return true; } };
}

describe("lowFlash storage", () => {
  it("uses the documented key", () => {
    expect(LOW_FLASH_STORAGE_KEY).toBe("goodcat.lowFlash");
  });
  it("defaults to false when missing", () => {
    expect(readLowFlash(fakeStorage())).toBe(false);
  });
  it("reads exact true/false", () => {
    expect(readLowFlash(fakeStorage({ [LOW_FLASH_STORAGE_KEY]: "true" }))).toBe(true);
    expect(readLowFlash(fakeStorage({ [LOW_FLASH_STORAGE_KEY]: "false" }))).toBe(false);
  });
  it.each(["", "1", "TRUE", "yes", "null", "{}", " true"])("malformed %j is false", (v) => {
    expect(readLowFlash(fakeStorage({ [LOW_FLASH_STORAGE_KEY]: v }))).toBe(false);
  });
  it("denied storage reads false without throwing", () => {
    expect(readLowFlash(denied)).toBe(false);
  });
});

describe("lowFlash preference", () => {
  it("defaults off and loads saved state", () => {
    expect(createLowFlashPreference(fakeStorage(), bus()).enabled).toBe(false);
    expect(createLowFlashPreference(fakeStorage({ [LOW_FLASH_STORAGE_KEY]: "true" }), bus()).enabled).toBe(true);
  });
  it("explicit initial state beats saved state", () => {
    const s = fakeStorage({ [LOW_FLASH_STORAGE_KEY]: "true" });
    expect(createLowFlashPreference(s, bus(), false).enabled).toBe(false);
    expect(createLowFlashPreference(fakeStorage(), bus(), true).enabled).toBe(true);
  });
  it.each(["title", "picker", "playing", "paused"] as const)("F toggles on %s", (screen) => {
    const s = fakeStorage();
    const p = createLowFlashPreference(s, bus());
    expect(p.toggle(screen, key("f"))).toBe(true);
    expect(p.enabled).toBe(true);
    expect(s.data.get(LOW_FLASH_STORAGE_KEY)).toBe("true");
    expect(p.toggle(screen, key("F"))).toBe(true);
    expect(p.enabled).toBe(false);
    expect(s.data.get(LOW_FLASH_STORAGE_KEY)).toBe("false");
  });
  it("ignores other screens, other keys, repeats and missing events", () => {
    const s = fakeStorage();
    const p = createLowFlashPreference(s, bus());
    expect(p.toggle("other", key("f"))).toBe(false);
    expect(p.toggle("title", key("g"))).toBe(false);
    expect(p.toggle("title", key("f", { repeat: true }))).toBe(false);
    expect(p.toggle("title")).toBe(false);
    expect(p.enabled).toBe(false);
    expect(s.data.size).toBe(0);
  });
  it.each([
    target("INPUT"), target("TEXTAREA"), target("SELECT"),
    target("DIV", { isContentEditable: true }),
  ])("ignores editable target %#", (t) => {
    const p = createLowFlashPreference(fakeStorage(), bus());
    expect(p.toggle("playing", key("f", { target: t }))).toBe(false);
    expect(p.enabled).toBe(false);
  });
  it("toggles in memory when storage is denied", () => {
    const p = createLowFlashPreference(denied, bus());
    expect(p.toggle("title", key("f"))).toBe(true);
    expect(p.enabled).toBe(true);
  });
  it("notifies subscribers only on change and supports unsubscribe", () => {
    const p = createLowFlashPreference(fakeStorage(), bus());
    const fn = vi.fn();
    const off = p.subscribe(fn);
    expect(fn).not.toHaveBeenCalled();
    p.toggle("title", key("f"));
    expect(fn).toHaveBeenLastCalledWith(true);
    p.toggle("title", key("f", { repeat: true }));
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    p.toggle("title", key("f"));
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("dispatches lowflashchange with detail.enabled", () => {
    const b = bus();
    const p = createLowFlashPreference(fakeStorage(), b);
    p.toggle("paused", key("f"));
    p.toggle("paused", key("f"));
    expect(b.events.map((e) => [e.type, e.detail])).toEqual([
      ["lowflashchange", { enabled: true }],
      ["lowflashchange", { enabled: false }],
    ]);
  });
});
