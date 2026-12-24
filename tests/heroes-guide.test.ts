import { afterEach, describe, expect, it, vi } from "vitest";
import { CHARACTERS } from "../src/gameplay";
import { getHeroPowerDescriptionById } from "../src/heroPowerDescription";
import { GUIDE_LABELS } from "../src/keyboardGuide";

const SETTINGS_GUIDE_ROWS = new Set([
  "M mute/unmute · V high contrast",
  "J/K music −/+10 · U/I effects −/+10",
  "F low flash · H hints in active play",
  "Reduced motion follows your system",
]);

async function bootGuide() {
  vi.resetModules();
  const listeners: Record<string, ((event: any) => void)[]> = {};
  let callback: ((time: number) => void) | null = null;
  let rows: Array<{ text: string; x: number; y: number; font: string; align: string }> = [];
  let saves = 0;
  let rects: Array<{ x: number; y: number; width: number; height: number }> = [];
  let font = "10px system-ui";
  let align = "start";
  const ctxTarget: any = {
    fillText(text: string, x: number, y: number) { rows.push({ text: String(text), x, y, font, align }); },
    save() { saves++; }, restore() {}, clip() {},
    rect(x: number, y: number, width: number, height: number) { rects.push({ x, y, width, height }); },
    set font(value: string) { font = value; }, get font() { return font; },
    set textAlign(value: string) { align = value; }, get textAlign() { return align; },
    measureText(text: string) { const size = Number(font.match(/\d+/)?.[0] ?? 10); return { width: String(text).length * size * 0.55 }; },
  };
  const ctx = new Proxy(ctxTarget, { get(target, key) { if (key in target) return target[key]; if (key === "createLinearGradient") return () => ({ addColorStop() {} }); return () => {}; }, set(target, key, value) { target[key] = value; return true; } });
  const style: any = new Proxy({}, { get(target, key) { if (key in target) return target[key]; return () => {}; }, set(target, key, value) { target[key] = value; return true; } });
  const offscreenContext: any = new Proxy({ drawImage() {} }, { get(target, key) { if (key in target) return target[key]; if (key === "createLinearGradient") return () => ({ addColorStop() {} }); return () => {}; }, set(target, key, value) { target[key] = value; return true; } });
  const document: any = {
    createElement: (tag: string) => tag === "canvas" ? { width: 0, height: 0, getContext: () => offscreenContext, ownerDocument: document } : { style: new Proxy({}, { get: () => () => {}, set: (target, key, value) => { target[key] = value; return true; } }) },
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
  function key(key: string) { const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} }; listeners.keydown.forEach((fn) => fn(event)); tick(); listeners.keyup.forEach((fn) => fn(event)); }
  return { key, rows: () => rows, saveCount: () => saves, bodyRects: () => rects, resize(width: number) { vi.stubGlobal("innerWidth", width); tick(); } };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(globalThis, "localStorage"); });

describe("Heroes guide canvas", () => {
  it.each([960, 375])("renders each hero and power once in the complete frame at %i px", async (width) => {
    const game = await bootGuide(); game.resize(width); game.key("h");
    const captureFrame = () => ({ rows: game.rows(), bodyRects: game.bodyRects(), saves: game.saveCount() });
    const frames = [captureFrame()];
    game.key("ArrowRight"); frames.push(captureFrame());
    game.key("ArrowRight"); frames.push(captureFrame());

    frames.forEach(({ rows, bodyRects, saves }, section) => {
      expect(rows.some((row) => row.text === GUIDE_LABELS[section])).toBe(true);
      const [body] = bodyRects;
      expect(body).toBeDefined();
      expect(rows.some((row) => row.text.toLowerCase().includes("close"))).toBe(true);
      expect(saves).toBeGreaterThan(0);
      const measure = (row: typeof rows[number]) => {
        const size = Number(row.font.match(/\d+/)?.[0] ?? 10), w = row.text.length * size * 0.55;
        const left = row.align === "left" || row.align === "start" ? row.x : row.align === "right" ? row.x - w : row.x - w / 2;
        return { left, right: left + w, top: row.y - size / 2, bottom: row.y + size / 2, size };
      };
      const measured = rows.filter((row) => row.text).map((row) => ({ row, bounds: measure(row) }));
      for (const hero of CHARACTERS) {
        const name = `${hero.name}:`, power = getHeroPowerDescriptionById(hero.id);
        const nameRows = measured.filter(({ row }) => row.text === name);
        const powerRows = measured.filter(({ row }) => row.text === power);
        if (section === 0) {
          expect(nameRows).toHaveLength(1);
          expect(powerRows).toHaveLength(1);
          expect(nameRows[0].row.y).toBe(powerRows[0].row.y);
          expect(nameRows[0].bounds.right).toBeLessThan(powerRows[0].bounds.left);
        } else {
          expect(nameRows).toHaveLength(0);
          expect(powerRows).toHaveLength(0);
        }
      }
      for (let a = 0; a < measured.length; a++) for (let b = a + 1; b < measured.length; b++) {
        const first = measured[a], second = measured[b];
        expect(first.bounds.left < second.bounds.right && second.bounds.left < first.bounds.right && first.bounds.top < second.bounds.bottom && second.bounds.top < first.bounds.bottom,
          `${first.row.text} overlaps ${second.row.text}`).toBe(false);
      }
      const heroText = (text: string) => CHARACTERS.some((hero) => text === `${hero.name}:` || text === getHeroPowerDescriptionById(hero.id));
      const footer = measured.find(({ row }) => row.text.toLowerCase().includes("close"))!;
      expect(footer).toBeDefined();
      for (const { row, bounds } of measured) {
        expect(bounds.left, row.text).toBeGreaterThanOrEqual(24);
        expect(bounds.right, row.text).toBeLessThanOrEqual(936);
        if (width === 375) expect(bounds.size, row.text).toBeGreaterThanOrEqual(heroText(row.text) ? 25 : 34);
        if (section === 0 && heroText(row.text)) {
          expect(bounds.top).toBeGreaterThanOrEqual(body.y);
          expect(bounds.bottom).toBeLessThanOrEqual(body.y + body.height);
        } else if (section === 2 && SETTINGS_GUIDE_ROWS.has(row.text)) {
          expect(bounds.top, row.text).toBeGreaterThanOrEqual(body.y);
          expect(bounds.bottom, row.text).toBeLessThanOrEqual(body.y + body.height);
        } else {
          expect(bounds.bottom <= body.y || bounds.top >= body.y + body.height, row.text).toBe(true);
        }
      }
      expect(body.y + body.height).toBeLessThan(footer.bounds.top);
      expect(body.height).toBeGreaterThanOrEqual(width < 701 ? 160 : 140);
    });
  });
});
