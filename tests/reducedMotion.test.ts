import { describe, expect, it, vi } from "vitest";
import {
  getMotionPreference,
  subscribeToMotionPreference,
  type MotionPreference,
} from "../src/reducedMotion";

const QUERY = "(prefers-reduced-motion: reduce)";

function fakeMedia(initial: boolean, style: "modern" | "legacy" = "modern") {
  const listeners = new Set<(e: { matches: boolean }) => void>();
  const queries: string[] = [];
  const mql: any = { matches: initial, media: QUERY };
  if (style === "modern") {
    mql.addEventListener = vi.fn((t: string, l: any) => { if (t === "change") listeners.add(l); });
    mql.removeEventListener = vi.fn((t: string, l: any) => { if (t === "change") listeners.delete(l); });
  } else {
    mql.addListener = vi.fn((l: any) => listeners.add(l));
    mql.removeListener = vi.fn((l: any) => listeners.delete(l));
  }
  return {
    win: { matchMedia: (q: string) => { queries.push(q); return mql; } } as Pick<Window, "matchMedia">,
    set(v: boolean) { mql.matches = v; for (const l of [...listeners]) l({ matches: v }); },
    listeners, queries, mql,
  };
}

describe("getMotionPreference", () => {
  it("returns reduce when the query matches, and queries the right media", () => {
    const m = fakeMedia(true);
    expect(getMotionPreference(m.win)).toBe("reduce");
    expect(m.queries).toEqual([QUERY]);
  });
  it("returns full when it does not match", () => {
    expect(getMotionPreference(fakeMedia(false).win)).toBe("full");
  });
  it("falls back to full without media support", () => {
    expect(getMotionPreference(undefined)).toBe("full");
    expect(getMotionPreference({} as Pick<Window, "matchMedia">)).toBe("full");
  });
  it("falls back to full when matchMedia throws", () => {
    const win = { matchMedia: () => { throw new Error("boom"); } } as Pick<Window, "matchMedia">;
    expect(getMotionPreference(win)).toBe("full");
  });
  it("falls back to full when matchMedia returns null", () => {
    const win = { matchMedia: () => null } as unknown as Pick<Window, "matchMedia">;
    expect(getMotionPreference(win)).toBe("full");
  });
});

describe.each(["modern", "legacy"] as const)("subscribeToMotionPreference (%s listeners)", style => {
  it("delivers the current preference immediately (reduce)", () => {
    const m = fakeMedia(true, style);
    const seen: MotionPreference[] = [];
    subscribeToMotionPreference(p => seen.push(p), m.win);
    expect(seen).toEqual(["reduce"]);
  });
  it("delivers full immediately when not matching", () => {
    const m = fakeMedia(false, style);
    const seen: MotionPreference[] = [];
    subscribeToMotionPreference(p => seen.push(p), m.win);
    expect(seen).toEqual(["full"]);
  });
  it("reacts to changes in both directions", () => {
    const m = fakeMedia(false, style);
    const seen: MotionPreference[] = [];
    subscribeToMotionPreference(p => seen.push(p), m.win);
    m.set(true);
    m.set(false);
    expect(seen).toEqual(["full", "reduce", "full"]);
  });
  it("registers via the expected interface", () => {
    const m = fakeMedia(false, style);
    subscribeToMotionPreference(() => {}, m.win);
    expect(m.listeners.size).toBe(1);
    if (style === "modern") expect(m.mql.addEventListener).toHaveBeenCalledWith("change", expect.any(Function));
    else expect(m.mql.addListener).toHaveBeenCalledTimes(1);
  });
  it("unsubscribe removes the listener, stops delivery, and is idempotent", () => {
    const m = fakeMedia(false, style);
    const seen: MotionPreference[] = [];
    const stop = subscribeToMotionPreference(p => seen.push(p), m.win);
    stop();
    expect(m.listeners.size).toBe(0);
    expect(() => { stop(); stop(); }).not.toThrow();
    m.set(true);
    expect(seen).toEqual(["full"]);
  });
  it("independent subscriptions do not affect each other", () => {
    const m = fakeMedia(false, style);
    const a: MotionPreference[] = [], b: MotionPreference[] = [];
    const stopA = subscribeToMotionPreference(p => a.push(p), m.win);
    subscribeToMotionPreference(p => b.push(p), m.win);
    stopA();
    m.set(true);
    expect(a).toEqual(["full"]);
    expect(b).toEqual(["full", "reduce"]);
  });
});

describe("subscribeToMotionPreference fallbacks", () => {
  it("calls once with full and returns a safe no-op when unsupported", () => {
    for (const win of [undefined, {} as Pick<Window, "matchMedia">]) {
      const seen: MotionPreference[] = [];
      const stop = subscribeToMotionPreference(p => seen.push(p), win);
      expect(seen).toEqual(["full"]);
      expect(() => { stop(); stop(); }).not.toThrow();
    }
  });
  it("falls back when matchMedia throws", () => {
    const win = { matchMedia: () => { throw new Error("nope"); } } as Pick<Window, "matchMedia">;
    const seen: MotionPreference[] = [];
    const stop = subscribeToMotionPreference(p => seen.push(p), win);
    expect(seen).toEqual(["full"]);
    expect(() => stop()).not.toThrow();
  });
  it("falls back when listener registration throws", () => {
    const win = {
      matchMedia: () => ({ matches: true, addEventListener: () => { throw new Error("x"); } }),
    } as unknown as Pick<Window, "matchMedia">;
    const seen: MotionPreference[] = [];
    const stop = subscribeToMotionPreference(p => seen.push(p), win);
    expect(seen.length).toBeGreaterThanOrEqual(1);
    expect(seen[seen.length - 1] === "full" || seen[0] === "reduce").toBe(true);
    expect(() => stop()).not.toThrow();
  });
});
