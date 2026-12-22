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

async function boot() {
  const storage = memoryStorage();
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  let drawn: string[] = [];

  let previousBottom = 70;
  const ctx = anything({
    fillText(text: string, x: number, y: number) {
      drawn.push(String(text));
      if (text === "KEYBOARD GUIDE") previousBottom = 70;
      if (drawn.includes("KEYBOARD GUIDE")) {
        const size = Number(ctx.font.match(/(\d+)px/)[1]);
        expect(x).toBe(480);
        expect(y - size / 2).toBeGreaterThan(previousBottom);
        previousBottom = y + size / 2;
        expect(previousBottom).toBeLessThan(570);
      }
    },
  });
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
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    listeners.keydown.forEach((fn) => fn(event));
    tick();
    listeners.keyup.forEach((fn) => fn(event));
  }
  tick();

  return { press, data: storage.data, frame: () => drawn };
}

afterEach(() => { vi.unstubAllGlobals(); });

function checkPage(frame: string[], page: number) {
  expect(frame.filter(row => row.includes("Page "))).toEqual([
    `← / →  Page ${page}/2     ·     H or ESC: close guide`,
  ]);
  const rows = frame.map(row => row.replace(/ +/g, " "));
  for (const label of [
    "P1 movement ↑ ↓ ← →", "P2 movement W A S D", "CHOOSE ← → or A / D",
    "CONFIRM ENTER or SPACE", "POWER Collect a glowing orb", "P Pause / resume",
    "C Start countdown", "R Restart", "T Return to title while paused", "H Toggle gameplay hints during play",
  ]) expect(rows.some(row => row.includes(label)), label).toBe(page === 1);
  for (const label of [
    "SOUND", "M Mute / unmute", "J / K Lower / raise music by 10%",
    "U / I Lower / raise effects by 10%", "DISPLAY", "V Toggle high contrast", "F Toggle low flash",
  ]) expect(rows.includes(label), label).toBe(page === 2);
}

describe.each([1, 2])("guide with %i highlighted", players => {
  it.each(["h", "H", "Escape"])("preserves the choice across both pages and %s", async close => {
    const { press, frame, data } = await boot();
    press(String(players));
    press("H");
    checkPage(frame(), 1);
    press(close);
    expect(frame()).toContain("How many players?");
    press("h");
    checkPage(frame(), 1);
    for (const key of ["ArrowRight", "Enter", " ", "a", "d", "1", "2", "p"]) {
      press(key);
      checkPage(frame(), 2);
    }
    press("ArrowLeft");
    checkPage(frame(), 1);
    press("ArrowRight");
    press(close);
    expect(frame()).toContain("How many players?");
    press("h");
    checkPage(frame(), 1);
    press(close);
    expect(data.has("goodcat.playerCount")).toBe(false);
    press(players === 1 ? "Enter" : " ");
    expect(data.get("goodcat.playerCount")).toBe(String(players));
    expect(frame()).toContain("PLAYER 1 — Choose your hero!");
    press("Enter");
    expect(frame().includes("PLAYER 2 — Choose your hero!")).toBe(players === 2);
  });
});

it("applies the advertised settings without leaving page two", async () => {
  const { press, frame, data } = await boot();
  press("h");
  press("ArrowRight");
  for (const [key, setting, value] of [
    ["m", "soundMuted", "true"], ["m", "soundMuted", "false"],
    ["j", "musicVolume", "90"], ["k", "musicVolume", "100"],
    ["u", "effectsVolume", "90"], ["i", "effectsVolume", "100"],
    ["v", "highContrast", "true"], ["f", "lowFlash", "true"],
  ]) {
    press(key);
    expect(data.get("goodcat." + setting)).toBe(value);
    checkPage(frame(), 2);
  }
});
