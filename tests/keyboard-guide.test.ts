import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE_LABELS, guideView, handleGuideKey, nextGuideSection, type GuideState, type PlayerCount } from "../src/keyboardGuide";

const title = (n: PlayerCount, h: PlayerCount = n): GuideState => ({ screen: "title", playerCount: n, highlightedPlayerCount: h });
const open = (n: PlayerCount): GuideState => handleGuideKey(title(n), "h", false).state;

describe("guide sections", () => {
  it("keeps exact labels, active marker, and ordinal", () => {
    expect(GUIDE_LABELS).toEqual(["Heroes and powers", "Objectives and gameplay", "Settings and accessibility"]);
    for (const section of [0, 1, 2] as const) {
      const view = guideView(section);
      expect(view.items.map((item) => item.label)).toEqual(GUIDE_LABELS);
      expect(view.items.filter((item) => item.active).map((item) => item.label)).toEqual([GUIDE_LABELS[section]]);
      expect(view.ordinal).toBe(`${section + 1}/3`);
    }
  });

  it.each([
    [0, "ArrowRight", 1], [0, "ArrowDown", 1], [1, "ArrowLeft", 0], [1, "ArrowUp", 0],
    [2, "ArrowRight", 0], [2, "ArrowDown", 0], [0, "ArrowLeft", 2], [0, "ArrowUp", 2],
  ] as const)("moves section %i with %s to %i", (from, key, to) => {
    expect(nextGuideSection(from, "ignore", key, false)).toBe(to);
  });

  it("ignores repeated and non-guide events", () => {
    expect(nextGuideSection(2, "ignore", "ArrowDown", true)).toBe(2);
    expect(nextGuideSection(1, "none", "ArrowDown", false)).toBe(1);
  });
});

async function bootGuide() {
  vi.resetModules();
  const listeners: Record<string, ((event: any) => void)[]> = {};
  let callback: ((time: number) => void) | null = null;
  let rows: Array<{ text: string; x: number; y: number; font: string; align: string; clipped: boolean }> = [];
  let saves = 0;
  let rects: Array<{ x: number; y: number; width: number; height: number }> = [];
  let clipped = false;
  const clipStack: boolean[] = [];
  let font = "10px system-ui";
  let align = "start";
  const ctxTarget: any = {
    fillText(text: string, x: number, y: number) { rows.push({ text: String(text), x, y, font, align, clipped }); },
    save() { saves++; clipStack.push(clipped); },
    restore() { clipped = clipStack.pop() ?? false; },
    clip() { clipped = true; },
    rect(x: number, y: number, width: number, height: number) { rects.push({ x, y, width, height }); },
    set font(value: string) { font = value; }, get font() { return font; },
    set textAlign(value: string) { align = value; }, get textAlign() { return align; },
    measureText(text: string) { const size = Number(font.match(/\d+/)?.[0] ?? 10); return { width: String(text).length * size * 0.55, actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2 }; },
  };
  const ctx = new Proxy(ctxTarget, { get(target, key) { if (key in target) return target[key]; if (key === "createLinearGradient") return () => ({ addColorStop() {} }); return () => {}; }, set(target, key, value) { target[key] = value; return true; } });
  const style: any = new Proxy({}, { get(target, key) { if (key in target) return target[key]; return () => {}; }, set(target, key, value) { target[key] = value; return true; } });
  const offscreenContext: any = new Proxy({ drawImage() {} }, { get(target, key) { if (key in target) return target[key]; if (key === "createLinearGradient") return () => ({ addColorStop() {} }); return () => {}; }, set(target, key, value) { target[key] = value; return true; } });
  const document: any = {
    createElement: (tag: string) => {
      if (tag !== "canvas") return { style: new Proxy({}, { get: () => () => {}, set: (target, key, value) => { target[key] = value; return true; } }) };
      return { width: 0, height: 0, getContext: () => offscreenContext, ownerDocument: document };
    },
    addEventListener() {},
  };
  const element: any = { hidden: false, textContent: "", style, width: 960, height: 640, ownerDocument: document, getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), getContext: () => ctx };
  ctxTarget.canvas = element;
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  const win: any = { addEventListener(type: string, fn: (event: any) => void) { (listeners[type] ??= []).push(fn); }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), localStorage: storage };
  vi.stubGlobal("window", win); vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("innerWidth", 1200); vi.stubGlobal("innerHeight", 900); vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("document", { ...document, getElementById: () => element, documentElement: element });
  vi.stubGlobal("Audio", function () { return new Proxy(function () {}, { get: () => () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return new Proxy(function () {}, { get: () => () => ({}) }); });
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { if (fn.name === "frame") callback = fn; return 1; });
  await import("../src/main");
  let time = 0;
  function tick() { rows = []; saves = 0; rects = []; const run = callback!; callback = null; run((time += 16)); }
  function key(key: string, repeat = false) {
    const event = { key, repeat, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    listeners.keydown.forEach((fn) => fn(event)); tick(); listeners.keyup.forEach((fn) => fn(event));
  }
  return { key, rows: () => rows, saveCount: () => saves, bodyRects: () => rects, resize(width: number) { vi.stubGlobal("innerWidth", width); tick(); } };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(globalThis, "localStorage"); });

describe("keyboard guide canvas", () => {
  it("guards repeats and handles all four arrows and wraps", async () => {
    const game = await bootGuide();
    game.key("h", true); expect(game.rows().some((row) => row.text === "KEYBOARD GUIDE")).toBe(false);
    game.key("H"); game.key("H", true); expect(game.rows().some((row) => row.text === "1/3")).toBe(true);
    game.key("ArrowRight", true); expect(game.rows().some((row) => row.text === "1/3")).toBe(true);
    game.key("ArrowRight"); expect(game.rows().some((row) => row.text === "2/3")).toBe(true);
    game.key("ArrowDown"); expect(game.rows().some((row) => row.text === "3/3")).toBe(true);
    game.key("ArrowRight"); expect(game.rows().some((row) => row.text === "1/3")).toBe(true);
    game.key("ArrowLeft"); expect(game.rows().some((row) => row.text === "3/3")).toBe(true);
    game.key("ArrowDown", true); expect(game.rows().some((row) => row.text === "3/3")).toBe(true);
    game.key("ArrowUp"); expect(game.rows().some((row) => row.text === "2/3")).toBe(true);
    game.key("ArrowLeft"); expect(game.rows().some((row) => row.text === "1/3")).toBe(true);
    game.key("Escape", true); expect(game.rows().some((row) => row.text === "1/3")).toBe(true);
    game.key("Escape"); expect(game.rows().some((row) => row.text === "KEYBOARD GUIDE")).toBe(false);
  });

  it.each([960, 375])("checks text bounds, row separation and body gap at %i px", async (width) => {
    const game = await bootGuide(); game.resize(width); game.key("h");
    for (let section = 0; section < 3; section++) {
      if (section) game.key("ArrowRight");
      const rows = game.rows().filter((row) => row.text && !row.clipped);
      expect(rows.some((row) => row.text === GUIDE_LABELS[section])).toBe(true);
      const measure = (row: typeof rows[number]) => {
        const size = Number(row.font.match(/\d+/)?.[0] ?? 10), w = row.text.length * size * 0.55;
        const left = row.align === "left" || row.align === "start" ? row.x : row.align === "right" ? row.x - w : row.x - w / 2;
        return { left, right: left + w, top: row.y - size / 2, bottom: row.y + size / 2, size };
      };
      const measured = rows.map((row) => ({ row, bounds: measure(row) }));
      for (let a = 0; a < measured.length; a++) for (let b = a + 1; b < measured.length; b++) {
        const first = measured[a], second = measured[b];
        expect(first.bounds.left < second.bounds.right && second.bounds.left < first.bounds.right && first.bounds.top < second.bounds.bottom && second.bounds.top < first.bounds.bottom,
          `${first.row.text} overlaps ${second.row.text}`).toBe(false);
      }
      const [body] = game.bodyRects(); expect(body).toBeDefined();
      const footer = rows.find((row) => row.text.includes("close"))!; expect(footer).toBeDefined();
      for (const { row, bounds } of measured) {
        expect(bounds.left, row.text).toBeGreaterThanOrEqual(24);
        expect(bounds.right, row.text).toBeLessThanOrEqual(936);
        if (width === 375) expect(bounds.size, row.text).toBeGreaterThanOrEqual(34);
        if (bounds.bottom <= body.y) continue;
        if (bounds.top >= body.y + body.height) continue;
        throw new Error(`Shared row ${row.text} enters reserved section body`);
      }
      expect(body.y + body.height).toBeLessThan(measure(footer).top);
      expect(body.height).toBeGreaterThanOrEqual(width < 701 ? 160 : 140);
      expect(game.saveCount()).toBeGreaterThan(0);
    }
  });

  it.each([960, 375])("reopens at the first section after H and Escape at %i px", async (width) => {
    const game = await bootGuide(); game.resize(width);
    for (const exit of ["h", "Escape"]) {
      game.key("h"); game.key("ArrowRight"); game.key("ArrowRight"); game.key(exit);
      expect(game.rows().some((row) => row.text === "How many players?")).toBe(true);
      game.key("h"); expect(game.rows().some((row) => row.text === "1/3")).toBe(true);
      expect(game.rows().some((row) => row.text === "Heroes and powers")).toBe(true);
      game.key("h");
    }
  });
});

describe.each([1, 2] as PlayerCount[])("keyboard guide (%i player)", (n) => {
  it("H and uppercase H open the guide from title, preserving counts", () => {
    for (const k of ["h", "H"]) {
      const r = handleGuideKey(title(n), k, false);
      expect(r.action).toBe("open");
      expect(r.state).toEqual({ screen: "guide", playerCount: n, highlightedPlayerCount: n });
    }
  });

  it("preserves a highlighted count that differs from the confirmed count", () => {
    const other = (n === 1 ? 2 : 1) as PlayerCount;
    const o = handleGuideKey(title(n, other), "h", false).state;
    const c = handleGuideKey(o, "Escape", false);
    expect(c.state).toEqual(title(n, other));
  });

  it.each(["h", "H", "Escape"])("%s closes the guide and restores the same count", (k) => {
    const r = handleGuideKey(open(n), k, false);
    expect(r.action).toBe("close");
    expect(r.state).toEqual(title(n));
  });

  it.each(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "1", "2", "Enter", " ", "p", "c", "r", "t"])(
    "%s is ignored while open",
    (k) => {
      const o = open(n);
      const r = handleGuideKey(o, k, false);
      expect(r.action).toBe("ignore");
      expect(r.state).toEqual(o);
    },
  );

  it("repeat events cannot close, open, or change selection", () => {
    const o = open(n);
    for (const k of ["h", "H", "Escape", "ArrowLeft", "Enter"]) {
      const r = handleGuideKey(o, k, true);
      expect(r.action).not.toBe("close");
      expect(r.state).toEqual(o);
    }
    const t = handleGuideKey(title(n), "h", true);
    expect(t.action).not.toBe("open");
    expect(t.state).toEqual(title(n));
  });

  it("H is a no-op during play", () => {
    const screen = "playing" as const;
    const s: GuideState = { screen, playerCount: n, highlightedPlayerCount: n };
    for (const k of ["h", "H"]) {
      const r = handleGuideKey(s, k, false);
      expect(r.action).toBe("none");
      expect(r.state).toEqual(s);
    }
  });

  it("opens from pause and returns there on either guide exit", () => {
    const paused: GuideState = { screen: "paused", playerCount: n, highlightedPlayerCount: n };
    const opened = handleGuideKey(paused, "H", false);
    expect(opened.action).toBe("open");
    expect(opened.state).toEqual({ ...paused, screen: "guide", returnTo: "paused" });
    for (const key of ["h", "Escape"]) {
      const closed = handleGuideKey(opened.state, key, false);
      expect(closed.action).toBe("close");
      expect(closed.state).toEqual(paused);
    }
  });

  it("non-guide keys on title are left to the consumer", () => {
    const r = handleGuideKey(title(n), "ArrowRight", false);
    expect(r.action).toBe("none");
    expect(r.state).toEqual(title(n));
  });

  it("Escape on title does not open the guide", () => {
    expect(handleGuideKey(title(n), "Escape", false).action).not.toBe("open");
  });
});
