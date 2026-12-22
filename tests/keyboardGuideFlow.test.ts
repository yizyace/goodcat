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

function memoryStorage(data = new Map<string, string>()) {
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

async function boot(storage: ReturnType<typeof memoryStorage>) {
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  let drawn: string[] = [];

  const lines: number[] = [];
  const ctx = anything({ fillText(text: string, x: number, y: number) {
    drawn.push(String(text));
    if (text === "KEYBOARD GUIDE" || lines.length) {
      expect(x).toBe(480);
      expect(y).toBeGreaterThanOrEqual(100);
      expect(y).toBeLessThanOrEqual(550);
      if (lines.length) expect(y - lines[lines.length - 1]).toBeGreaterThanOrEqual(28);
      lines.push(y);
    }
  } });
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
    lines.length = 0;
    const run = nextFrame!;
    nextFrame = null;
    run((time += 16));
  }
  function press(key: string) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    listeners.keydown.forEach((fn) => fn(event));
    tick();
    listeners.keyup.forEach((fn) => fn(event));
  }
  tick();

  return { press, status: () => document.getElementById("small-status")?.textContent, text: () => drawn.join("|") };
}

afterEach(() => { vi.unstubAllGlobals(); });

it("keeps the advertised sound and display bindings active on page two", async () => {
  const { press, status, text } = await boot(memoryStorage());
  press("H");
  press("ArrowRight");
  for (const [key, feedback] of [
    ["m", "M sound Off"], ["m", "M sound On"],
    ["j", "Music 90%"], ["k", "Music 100%"],
    ["u", "Effects 90%"], ["i", "Effects 100%"],
    ["v", "V contrast On"], ["v", "V contrast Off"],
    ["f", "F low flash On"], ["f", "F low flash Off"],
  ]) {
    press(key);
    expect(status()).toContain(feedback);
    expect(text()).toContain("2/2");
  }
});

describe.each([1, 2])("guide with %i highlighted", players => {
  it("renders both pages and preserves the selection until confirmation", async () => {
    const storage = memoryStorage();
    const { press, text } = await boot(storage);
    press(String(players));
    function checkPage(page: number) {
      const controls = ["P1 movement     ↑  ↓  ←  →", "P2 movement     W  A  S  D",
        "← → or A / D", "ENTER or SPACE", "Collect a glowing orb", "P  Pause / resume",
        "C  Start countdown", "R  Restart", "T  Return to title", "H  Toggle gameplay hints"];
      const settings = ["M  Mute / unmute", "J  Music down", "K  Music up", "U  Effects down",
        "I  Effects up", "V  Toggle high contrast", "F  Toggle low flash"];
      for (const row of page === 1 ? controls : settings) expect(text()).toContain(row);
      for (const row of page === 1 ? settings : controls) expect(text()).not.toContain(row);
      expect(text()).toContain(page === 1 ? "1/2     Sound & display →" : "← Controls     2/2");
      expect(text()).toContain("H or ESC: close guide");
    }
    for (const close of ["H", "h", "Escape"]) {
      for (const page of [1, 2]) {
        press("h");
        checkPage(1);
        press("ArrowRight");
        checkPage(2);
        if (page === 1) press("ArrowLeft");
        for (const key of ["Enter", " ", String(3 - players)]) {
          press(key);
          checkPage(page);
        }
        press(close);
        expect(text()).toContain("How many players?");
        expect(storage.getItem("goodcat.playerCount")).toBeNull();
      }
    }
    press("Enter");
    expect(storage.getItem("goodcat.playerCount")).toBe(String(players));
    expect(text()).toContain("PLAYER 1 — Choose your hero!");
    press("Enter");
    expect(text().includes("PLAYER 2 — Choose your hero!")).toBe(players === 2);
  });
});
