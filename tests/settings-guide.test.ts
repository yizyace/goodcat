import { afterEach, describe, expect, it, vi } from "vitest";

const SETTING_ROWS = [
  "M mute/unmute · V high contrast",
  "J/K music −/+10 · U/I effects −/+10",
  "F low flash · H hints in active play",
  "Reduced motion follows your system",
];
const PREF_KEYS = [
  "goodcat.playerCount", "goodcat.soundMuted", "goodcat.musicVolume", "goodcat.effectsVolume",
  "goodcat.highContrast", "goodcat.lowFlash", "goodcat.gameplayHelpVisible",
  "goodcat.lastHero.player1", "goodcat.lastHero.player2",
];

async function boot(width: number) {
  vi.resetModules();
  const listeners: Record<string, Array<(event: any) => void>> = {};
  let frame: ((time: number) => void) | null = null;
  let time = 0;
  let rows: Array<{ text: string; x: number; y: number; font: string; align: string }> = [];
  let font = "10px system-ui";
  let align = "start";
  let clipDepth = 0;
  const clipStack: number[] = [];
  const ctxTarget: any = {
    fillText(text: string, x: number, y: number) { rows.push({ text: String(text), x, y, font, align }); },
    save() { clipStack.push(clipDepth); }, restore() { clipDepth = clipStack.pop() ?? 0; },
    clip() { clipDepth++; }, rect() {},
    measureText(text: string) { const size = Number(font.match(/\d+/)?.[0] ?? 10); return { width: String(text).length * size * 0.55, actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2 }; },
    set font(value: string) { font = value; }, get font() { return font; },
    set textAlign(value: string) { align = value; }, get textAlign() { return align; },
  };
  const ctx = new Proxy(ctxTarget, { get(target, key) { if (key in target) return target[key]; if (key === "createLinearGradient") return () => ({ addColorStop() {} }); return () => {}; }, set(target, key, value) { target[key] = value; return true; } });
  const offscreen = new Proxy({ drawImage() {} } as any, { get(target, key) { if (key in target) return target[key]; if (key === "createLinearGradient") return () => ({ addColorStop() {} }); return () => {}; }, set(target, key, value) { target[key] = value; return true; } });
  const doc: any = { createElement: (tag: string) => tag === "canvas" ? { width: 0, height: 0, getContext: () => offscreen } : { style: {} }, addEventListener() {} };
  const canvas: any = { hidden: false, textContent: "", style: {}, width: 960, height: 640, ownerDocument: doc, getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), getContext: () => ctx };
  ctxTarget.canvas = canvas;
  const data = new Map(PREF_KEYS.map((key, i) => [key, `seed-${i}`]));
  const writes: string[] = [];
  const storage = {
    getItem(key: string) { return data.get(key) ?? null; },
    setItem(key: string, value: string) { writes.push(`set:${key}`); data.set(key, value); },
    removeItem(key: string) { writes.push(`remove:${key}`); data.delete(key); },
  };
  const listenersWindow: any = {
    localStorage: storage,
    addEventListener(type: string, fn: (event: any) => void) { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  vi.stubGlobal("window", listenersWindow); vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("innerWidth", width); vi.stubGlobal("innerHeight", 900); vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("document", { ...doc, getElementById: () => canvas, documentElement: { ...canvas, style: { setProperty() {} } } });
  vi.stubGlobal("Audio", function () { return new Proxy(function () {}, { get: () => () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return new Proxy(function () {}, { get: () => () => ({}) }); });
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { if (fn.name === "frame") frame = fn; return 1; });
  await import("../src/main");
  function tick() { rows = []; const run = frame!; frame = null; run((time += 16)); }
  function key(key: string) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    listeners.keydown.forEach(fn => fn(event)); tick(); listeners.keyup.forEach(fn => fn(event));
  }
  tick();
  return { key, rows: () => rows, data, writes, snapshot: () => JSON.stringify([...data].filter(([key]) => PREF_KEYS.includes(key)).sort()), preferenceWrites: () => writes.filter(write => PREF_KEYS.some(key => write.endsWith(key))) };
}

function bounds(row: { text: string; x: number; y: number; font: string; align: string }) {
  const size = Number(row.font.match(/\d+/)?.[0] ?? 10), width = row.text.length * size * 0.55;
  const left = row.align === "left" || row.align === "start" ? row.x : row.align === "right" ? row.x - width : row.x - width / 2;
  return { left, right: left + width, top: row.y - size / 2, bottom: row.y + size / 2, size };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(globalThis, "localStorage"); });

describe("Settings guide in the real application", () => {
  it.each([960, 375])("renders four measured, separated rows only on section 3/3 at %i px", async width => {
    const game = await boot(width);
    game.key("h"); game.key("ArrowRight"); game.key("ArrowRight");
    expect(game.rows().some(row => row.text === "3/3")).toBe(true);
    const settings = game.rows().filter(row => SETTING_ROWS.includes(row.text));
    expect(settings.map(row => row.text)).toEqual(SETTING_ROWS);
    const measured = settings.map(row => ({ row, box: bounds(row) }));
    const body = width < 701 ? { x: 48, y: 390, width: 864, height: 165 } : { x: 140, y: 365, width: 680, height: 145 };
    for (const { row, box } of measured) {
      expect(box.left, row.text).toBeGreaterThanOrEqual(body.x);
      expect(box.right, row.text).toBeLessThanOrEqual(body.x + body.width);
      expect(box.top, row.text).toBeGreaterThanOrEqual(body.y);
      expect(box.bottom, row.text).toBeLessThanOrEqual(body.y + body.height);
      expect(box.size).toBe(width < 701 ? 34 : 20);
    }
    for (let i = 1; i < measured.length; i++) expect(measured[i].box.top).toBeGreaterThan(measured[i - 1].box.bottom);
    expect(game.rows().filter(row => SETTING_ROWS.includes(row.text))).toHaveLength(4);
    game.key("ArrowLeft");
    expect(game.rows().some(row => SETTING_ROWS.includes(row.text))).toBe(false);
    game.key("ArrowLeft");
    expect(game.rows().some(row => SETTING_ROWS.includes(row.text))).toBe(false);
  });

  it.each(["h", "Escape"])("preserves the entire seeded preference snapshot when closed with %s", async exit => {
    const game = await boot(960);
    const before = game.snapshot();
    game.key("h"); game.key("ArrowRight"); game.key("ArrowRight");
    game.key(exit);
    expect(game.rows().some(row => row.text === "How many players?")).toBe(true);
    expect(game.snapshot()).toBe(before);
    expect(game.preferenceWrites()).toEqual([]);
  });
});
