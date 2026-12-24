import { drawObjectives, OBJECTIVES_GUIDE_ROWS, type GuideBody } from "../src/objectives";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE_LABELS } from "../src/keyboardGuide";

async function bootGuide() {
  vi.resetModules();
  const listeners: Record<string, ((event: any) => void)[]> = {};
  let callback: ((time: number) => void) | null = null;
  const rows: Array<{ text: string; x: number; y: number; font: string; align: string }> = [];
  const composites: Array<{ image: unknown; x: number; y: number; width: number; height: number }> = [];
  const sectionRows: Array<{ text: string; x: number; y: number; font: string }> = [];
  let font = "10px system-ui", align = "start";
  const target: any = {
    fillText(text: string, x: number, y: number) { rows.push({ text: String(text), x, y, font, align }); },
    drawImage(image: unknown, x: number, y: number, width: number, height: number) { composites.push({ image, x, y, width, height }); },
    save() {}, restore() {}, rect() {},
    set font(value: string) { font = value; }, get font() { return font; },
    set textAlign(value: string) { align = value; }, get textAlign() { return align; },
    measureText(text: string) { const size = Number(font.match(/\d+/)?.[0] ?? 10); return { width: text.length * size * 0.55, actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2 }; },
  };
  const ctx = new Proxy(target, { get(t, key) { if (key in t) return t[key]; if (key === "createLinearGradient") return () => ({ addColorStop() {} }); return () => {}; }, set(t, key, value) { t[key] = value; return true; } });
  const layerCtx: any = { clearRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, textAlign: "center", textBaseline: "middle", fillStyle: "#fff", font: "10px system-ui", fillText(text: string, x: number, y: number) { sectionRows.push({ text, x, y, font: this.font }); } };
  const layer: any = { width: 0, height: 0, getContext: () => layerCtx };
  const element: any = { style: new Proxy({}, { get: (t, k) => k in t ? t[k as any] : () => {}, set: (t, k, v) => { t[k as any] = v; return true; } }), hidden: false, width: 960, height: 640, ownerDocument: { createElement: () => layer }, getContext: () => ctx, getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }) };
  const canvas: any = element; target.canvas = canvas;
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  const win: any = { addEventListener(type: string, fn: (event: any) => void) { (listeners[type] ??= []).push(fn); }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), localStorage: storage };
  vi.stubGlobal("window", win); vi.stubGlobal("localStorage", storage); vi.stubGlobal("innerWidth", 1200); vi.stubGlobal("innerHeight", 900); vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("document", { getElementById: () => canvas, documentElement: { style: { setProperty() {} } }, createElement: () => canvas, addEventListener() {} });
  vi.stubGlobal("Audio", function () { return new Proxy(function () {}, { get: () => () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return new Proxy(function () {}, { get: () => () => ({}) }); });
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { if (fn.name === "frame") callback = fn; return 1; });
  await import("../src/main");
  let time = 0;
  function tick() { const run = callback!; callback = null; run((time += 16)); }
  function key(key: string, repeat = false) { const event = { key, repeat, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} }; listeners.keydown.forEach((fn) => fn(event)); tick(); listeners.keyup.forEach((fn) => fn(event)); }
  return { key, rows: () => rows, sectionRows: () => sectionRows, composites: () => composites, layer };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(globalThis, "localStorage"); });

function makeCanvas() {
  const painted: Array<{ text: string; x: number; y: number; font: string }> = [];
  const composites: Array<{ image: HTMLCanvasElement; x: number; y: number; width: number; height: number }> = [];
  const layerContext: any = {
    clearRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    fillText(text: string, x: number, y: number) { painted.push({ text, x, y, font: this.font }); },
    font: "10px system-ui", textAlign: "start", textBaseline: "alphabetic", fillStyle: "#000",
  };
  const layer: any = { width: 0, height: 0, getContext: () => layerContext };
  const destination: any = {
    ownerDocument: { createElement: (tag: string) => { expect(tag).toBe("canvas"); return layer; } },
  };
  const destinationContext: any = {
    canvas: destination,
    drawImage(image: HTMLCanvasElement, x: number, y: number, width: number, height: number) {
      composites.push({ image, x, y, width, height });
    },
  };
  return { destinationContext, layer, painted, composites };
}

describe("objectives guide section", () => {
  it("states the current objectives, gameplay, and boss timing", () => {
    expect(OBJECTIVES_GUIDE_ROWS).toHaveLength(4);
    expect(OBJECTIVES_GUIDE_ROWS.join(" ")).toMatch(/touch kittens to rescue/i);
    expect(OBJECTIVES_GUIDE_ROWS.join(" ")).toMatch(/glowing orbs.*powers/i);
    expect(OBJECTIVES_GUIDE_ROWS.join(" ")).toMatch(/3 times.*5 seconds/i);
    expect(OBJECTIVES_GUIDE_ROWS.join(" ")).toMatch(/7 levels.*save all kittens.*catch boss/i);
  });

  it("connects the real guide events to objectives only in section 2 and exits cleanly", async () => {
    const game = await bootGuide();
    game.key("h");
    expect(game.rows().some((row) => row.text === GUIDE_LABELS[0])).toBe(true);
    expect(game.composites()).toHaveLength(0);
    game.key("ArrowRight");
    expect(game.rows().some((row) => row.text === GUIDE_LABELS[1])).toBe(true);
    expect(game.sectionRows().map((row) => row.text)).toEqual(OBJECTIVES_GUIDE_ROWS);
    expect(game.composites()).toHaveLength(1);
    const expectedBody = { x: 140, y: 365, width: 680, height: 145 };
    expect(game.composites()[0]).toMatchObject(expectedBody);
    game.key("ArrowRight");
    expect(game.rows().some((row) => row.text === GUIDE_LABELS[2])).toBe(true);
    expect(game.composites()).toHaveLength(1);
    game.key("ArrowLeft");
    expect(game.composites()).toHaveLength(2);
    game.key("ArrowLeft");
    expect(game.composites()).toHaveLength(2);
    game.key("ArrowRight"); game.key("ArrowRight");
    expect(game.composites()).toHaveLength(3);
    game.key("h");
    expect(game.composites()).toHaveLength(3);
  });

  it.each([
    [{ x: 140, y: 365, width: 680, height: 145 }, "20px"],
    [{ x: 48, y: 390, width: 864, height: 165 }, "34px"],
  ] as const)("composites four readable rows inside body %o", (body: GuideBody, fontSize: string) => {
    const canvas = makeCanvas();
    drawObjectives(canvas.destinationContext, body);
    expect(canvas.layer.width).toBe(body.width);
    expect(canvas.layer.height).toBe(body.height);
    expect(canvas.painted.map((row) => row.text)).toEqual(OBJECTIVES_GUIDE_ROWS);
    expect(canvas.painted.every((row) => row.font.includes(fontSize))).toBe(true);
    const size = Number(fontSize.match(/\d+/)![0]);
    const estimated = canvas.painted.map((row) => {
      const textWidth = row.text.length * size * 0.55;
      return { left: row.x - textWidth / 2, right: row.x + textWidth / 2, top: row.y - size / 2, bottom: row.y + size / 2 };
    });
    for (const bounds of estimated) {
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(body.width);
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.bottom).toBeLessThanOrEqual(body.height);
    }
    for (let i = 1; i < estimated.length; i++) expect(estimated[i - 1].bottom).toBeLessThanOrEqual(estimated[i].top);
    expect(canvas.composites).toEqual([{ image: canvas.layer, ...body }]);
  });
});
