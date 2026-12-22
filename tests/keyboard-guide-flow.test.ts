// Drives the real game through its public surface only: keyboard events in,
// canvas text and device storage out. Each boot() is a fresh page load.
import { afterEach, describe, expect, it, vi } from "vitest";
/** Accepts any property access or call, for canvas, audio and DOM stubs. */
function anything(overrides: Record<string | symbol, unknown> = {}): any {
  const target: any = function () {};
  return new Proxy(target, {
    get(_t, key) {
      if (key in overrides) return overrides[key];
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === "then") return undefined;
      return (overrides[key] = anything());
    },
    set(_t, key, value) { overrides[key] = value; return true; },
    apply: () => anything(),
    construct: () => anything(),
  });
}

function element(extra: Record<string, unknown> = {}) {
  return anything({
    hidden: false,
    textContent: "",
    style: anything(),
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }),
    ...extra,
  });
}

async function boot() {
  const storage = { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() };
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  let drawn: string[] = [];

  const ctx = anything({ fillText: (text: string) => { drawn.push(String(text)); } });
  const elements = new Map<string, unknown>();
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const win: any = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  win.localStorage = storage;
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    documentElement: element(),
    createElement: () => element(),
    addEventListener() {},
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    // The game loop is the only callback that needs to run.
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });

  await import("../src/main");

  function tick() {
    drawn = [];
    const run = nextFrame!;
    nextFrame = null;
    run((time += 16));
  }
  function press(key: string) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: vi.fn() };
    listeners.keydown.forEach((fn) => fn(event));
    if (drawn.includes("KEYBOARD GUIDE")) expect(event.preventDefault).toHaveBeenCalled();
    tick();
    listeners.keyup.forEach((fn) => fn(event));
  }
  tick();

  return { press, texts: () => drawn, writes: storage.setItem };
}

afterEach(() => vi.unstubAllGlobals());

describe.each([1, 2])("guide with %i player mode highlighted", (players) => {
  it("isolates paging from selection and resets after every close", async () => {
    const { press, texts, writes } = await boot();
    function checkPage(page: number) {
      const lines = texts();
      expect(lines.filter(line => line.startsWith("Page "))).toEqual([`Page ${page}/2`]);
      expect(lines).toContain("← / →  Change page");
      expect(lines).toContain("H or ESC: close guide");
      expect(lines.includes("PAUSE CONTROLS")).toBe(page === 1);
      expect(lines.includes("SOUND")).toBe(page === 2);
      const content = lines.join("\n").replace(/ +/g, " ");
      for (const row of page === 1 ? [
        "P1 movement ↑ ↓ ← →", "P2 movement W A S D", "CHOOSE ← → or A / D",
        "CONFIRM ENTER or SPACE", "Collect a glowing orb", "P Pause / resume",
        "C Start countdown", "R Restart", "T Return to title", "H Toggle gameplay hints",
      ] : [
        "M Mute / unmute", "J / K Music volume down / up", "U / I Effects volume down / up",
        "DISPLAY", "V Toggle high contrast", "F Toggle low flash",
      ]) expect(content).toContain(row);
    }

    press(String(players));
    for (const page of [2, 1]) {
      for (const close of ["Escape", "h", "H"]) {
        press("H");
        checkPage(1);
        if (page === 2) {
          press("ArrowRight");
          checkPage(2);
          press("ArrowLeft");
          checkPage(1);
          press("ArrowRight");
          checkPage(2);
        }
        for (const key of ["Enter", " ", "a", "d", "1", "2", page === 1 ? "ArrowLeft" : "ArrowRight"]) {
          press(key);
          checkPage(page);
        }
        press(close);
        expect(texts()).toContain("H  ·  KEYBOARD GUIDE");
        expect(writes.mock.calls.some(([key]) => key === "goodcat.playerCount")).toBe(false);
      }
    }
    press("Enter");
    expect(writes).toHaveBeenCalledWith("goodcat.playerCount", String(players));
    expect(texts().join(" ")).toContain("PLAYER 1 — Choose");
    press("Enter");
    expect(texts().join(" ")).toContain(players === 2 ? "PLAYER 2 — Choose" : "Level 1");
  });
});
