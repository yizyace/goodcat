// Drives the real game through keyboard events and animation frames, and reads
// back canvas/DOM text. The clock is simulated, so no wall-clock time is used.
import { afterEach, describe, expect, it, vi } from "vitest";

/** A frame rate readout such as "50 FPS" or "FPS: 50". Key hints do not match. */
const FPS = /(?:(\d+(?:\.\d+)?)\s*(?:fps|frames per second))|(?:(?:fps|frames per second)\s*:?\s*(\d+(?:\.\d+)?))/i;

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

async function boot() {
  vi.resetModules();
  // Same kitten and power-up layout on every boot, so runs can be compared.
  let seed = 1;
  vi.spyOn(Math, "random").mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);

  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let drawn: { text: string; x: number; y: number }[] = [];
  const record = (text: unknown, x: number, y: number) => { drawn.push({ text: String(text), x, y }); };
  const ctx = anything({ fillText: record, strokeText: record });

  const created: any[] = [];
  const element = (extra: Record<string, unknown> = {}) => {
    const el = anything({
      hidden: false,
      textContent: "",
      style: anything(),
      getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }),
      ...extra,
    });
    created.push(el);
    return el;
  };
  const elements = new Map<string, any>();
  const byId = (id: string) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  class FakeElement { isContentEditable = false; tagName = "INPUT"; }

  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("document", {
    getElementById: (id: string) => (id === "game" ? canvas : byId(id)),
    documentElement: element(),
    body: element(),
    createElement: () => element(),
    addEventListener() {},
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", FakeElement);
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });

  await import("../src/main");

  function tick(frames = 1, stepMs = 20) {
    for (let i = 0; i < frames; i++) {
      drawn = [];
      const run = nextFrame!;
      nextFrame = null;
      time += stepMs;
      run(time);
    }
  }
  function send(type: "keydown" | "keyup" | "blur", key: string, extra: Record<string, unknown> = {}) {
    if (type === "blur") {
      listeners.blur.forEach((fn) => fn({}));
      return { defaultPrevented: false };
    }
    const event = {
      key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      target: null as unknown, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      ...extra,
    };
    listeners[type].forEach((fn) => fn(event));
    return event;
  }
  /** One complete key press followed by a frame. */
  function press(key: string) {
    send("keydown", key);
    tick();
    send("keyup", key);
  }
  /** Visible frame rate readouts after letting enough frames pass to take a sample. */
  function readouts(stepMs = 20): string[] {
    tick(150, stepMs);
    const dom = created
      .filter((el) => el.hidden !== true && el.style.display !== "none")
      .map((el) => String(el.textContent));
    return [...drawn.map((d) => d.text), ...dom].filter((text) => FPS.test(text));
  }
  const shown = () => readouts().length > 0;
  const paused = () => !String(byId("small-title").textContent).endsWith("P pause");
  const position = (label: "P1" | "P2") => {
    const hit = drawn.find((d) => d.text === label);
    if (!hit) throw new Error(label + " marker is not on screen");
    return { x: hit.x, y: hit.y };
  };
  /** From the title screen, start a two-player game. */
  function start() {
    press("2");
    press("Enter");
    press("Enter");
    press("Enter");
    tick();
  }
  tick();

  return { tick, send, press, readouts, shown, paused, position, start, byId, data, FakeElement };
}

async function playing() {
  const game = await boot();
  game.start();
  expect(game.paused()).toBe(false);
  return game;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("frame rate display (B)", () => {
  it("is hidden when play begins", async () => {
    const game = await playing();
    expect(game.readouts()).toEqual([]);
  });

  it.each(["b", "B"])("is shown by one press of %s and hidden by the next", async (key) => {
    const game = await playing();
    game.press(key);
    expect(game.shown()).toBe(true);
    game.press(key);
    expect(game.shown()).toBe(false);
    game.press(key);
    expect(game.shown()).toBe(true);
  });

  it.each([[20, 50], [40, 25]])("reports frames per second for %i ms frames", async (stepMs, fps) => {
    const game = await playing();
    game.press("b");
    const text = game.readouts(stepMs)[0];
    expect(text).toBeDefined();
    const match = FPS.exec(text)!;
    expect(Math.abs(Number(match[1] ?? match[2]) - fps)).toBeLessThanOrEqual(1);
  });

  it("consumes the B key", async () => {
    const game = await playing();
    expect(game.send("keydown", "b").defaultPrevented).toBe(true);
  });

  it.each([
    { ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true },
  ])("ignores modified B shortcuts (%o)", async (modifiers) => {
    const game = await playing();
    const event = game.send("keydown", "b", modifiers);
    expect(event.defaultPrevented).toBe(false);
    expect(game.shown()).toBe(false);
  });

  it("rearms B after blur loses its keyup", async () => {
    const game = await playing();
    game.send("keydown", "b");
    expect(game.shown()).toBe(true);
    game.send("blur", "");
    game.press("p");
    game.press("b");
    expect(game.shown()).toBe(false);
  });

  it("toggles once while the key is held, until released and pressed again", async () => {
    const game = await playing();
    game.send("keydown", "b");
    for (let i = 0; i < 5; i++) { game.send("keydown", "b", { repeat: true }); game.tick(); }
    game.send("keydown", "b");
    expect(game.shown()).toBe(true);
    game.send("keyup", "b");
    game.send("keydown", "b");
    game.send("keydown", "b", { repeat: true });
    expect(game.shown()).toBe(false);
  });

  it("does not toggle on the title screen or picker", async () => {
    const game = await boot();
    game.press("b");
    game.press("2");
    game.press("Enter");
    game.press("b");
    game.press("Enter");
    game.press("Enter");
    expect(game.shown()).toBe(false);
  });

  it.each([false, true])("does not toggle while paused (display shown: %s)", async (visible) => {
    const game = await playing();
    if (visible) game.press("b");
    game.press("p");
    game.press("b");
    game.press("p");
    expect(game.paused()).toBe(false);
    expect(game.shown()).toBe(visible);
  });

  it("does not toggle during the resume countdown", async () => {
    const game = await playing();
    game.press("p");
    game.press("c");
    game.press("b");
    game.tick(200);
    expect(game.paused()).toBe(false);
    expect(game.shown()).toBe(false);
  });

  it("does not toggle from an editable control", async () => {
    const game = await playing();
    game.send("keydown", "b", { target: new game.FakeElement() });
    game.send("keyup", "b");
    expect(game.shown()).toBe(false);
  });

  it("is hidden again after a restart", async () => {
    const game = await playing();
    game.press("b");
    game.press("p");
    game.press("r");
    game.press("Enter");
    game.press("p");
    expect(game.paused()).toBe(false);
    expect(game.shown()).toBe(false);
  });

  it("is hidden again after returning to the title", async () => {
    const game = await playing();
    game.press("b");
    game.press("p");
    game.press("t");
    game.press("Enter");
    expect(game.shown()).toBe(false);
    game.start();
    expect(game.shown()).toBe(false);
  });
});

describe("existing behaviour with the frame rate shortcut", () => {
  it("leaves movement and timing unchanged while being toggled", async () => {
    async function run(toggle: boolean) {
      const game = await playing();
      const path = [game.position("P1"), game.position("P2")];
      game.send("keydown", "ArrowRight");
      game.send("keydown", "w");
      for (let i = 0; i < 30; i++) {
        if (toggle && i % 10 === 5) game.send("keydown", "b");
        if (toggle && i % 10 === 7) game.send("keyup", "b");
        game.tick();
        path.push(game.position("P1"), game.position("P2"));
      }
      return path;
    }
    const without = await run(false);
    expect(without.at(-2)!.x).toBeGreaterThan(without[0].x);
    expect(without.at(-1)!.y).toBeLessThan(without[1].y);
    expect(await run(true)).toEqual(without);
  });

  it("leaves the resume countdown length unchanged", async () => {
    async function framesToResume(visible: boolean) {
      const game = await playing();
      if (visible) game.press("b");
      game.press("p");
      game.press("c");
      let frames = 0;
      while (game.paused() && frames < 1000) { game.tick(); frames++; }
      return frames;
    }
    const without = await framesToResume(false);
    expect(without).toBeGreaterThan(100);
    expect(without).toBeLessThan(1000);
    expect(await framesToResume(true)).toBe(without);
  });

  it("keeps pause, help, sound, volume, contrast, low flash and Escape working", async () => {
    const game = await playing();
    game.press("b");
    game.press("p");
    expect(game.paused()).toBe(true);
    game.press("p");
    expect(game.paused()).toBe(false);

    const help = game.byId("help").hidden;
    game.press("h");
    expect(game.byId("help").hidden).toBe(!help);

    const status = () => String(game.byId("small-status").textContent);
    game.press("m");
    expect(status()).toContain("M sound Off");
    game.press("v");
    expect(status()).toContain("V contrast On");
    game.press("f");
    expect(status()).toContain("F low flash On");
    const before = status();
    game.press("j");
    expect(status()).not.toBe(before);
    expect(game.shown()).toBe(true);

    game.press("Escape");
    expect(String(game.byId("small-title").textContent)).toContain("Enter play");
  });
});
