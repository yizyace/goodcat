// Drives the real game through its public surface only: keyboard events in,
// canvas text and device storage out. Each boot() is a fresh page load.
import { afterEach, expect, it, vi } from "vitest";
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
  win.localStorage = memoryStorage();
  vi.stubGlobal("localStorage", win.localStorage);
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const handlers: Record<string, (event: unknown) => void> = {};
  const button = element({
    addEventListener(type: string, fn: (event: unknown) => void) { handlers[type] = fn; },
  });
  const attributes = new Map<string, string>();
  const before = vi.fn();
  elements.set("app", element({ before, setAttribute: attributes.set.bind(attributes) }));
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    documentElement: element(),
    createElement: (tag: string) => tag === "button" ? button : element(),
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

  function activate(key?: string) {
    const preventDefault = vi.fn();
    if (key) {
      for (const type of ["keydown", "keyup"]) {
        const stopPropagation = vi.fn();
        const event = { key, preventDefault, stopPropagation };
        handlers[type](event);
        if (!stopPropagation.mock.calls.length) listeners[type].forEach(fn => fn(event));
        expect(stopPropagation).toHaveBeenCalled();
      }
    }
    expect(preventDefault).not.toHaveBeenCalled();
    handlers.click({});
  }
  const read = (id: string) => document.getElementById(id)!.textContent;
  function check(visible: boolean, hint: string) {
    expect(before).toHaveBeenCalledWith(button);
    expect(canvas.tabIndex).toBe(0);
    expect(attributes.get("role")).toBe("main");
    expect(attributes.get("aria-label")).toBe("Super Kitties — Kitty Rescue!");
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe(visible ? "Hide title" : "Show title");
    const brand = visible ? "Super Kitties 🦸‍♀️" : "";
    expect(read("title")).toBe(brand);
    expect(read("small-title")).toBe((visible ? brand + " · " : "") + hint);
  }
  return { check, activate, press, read, tick, drawn: () => drawn,
    resize(width: number) {
      vi.stubGlobal("innerWidth", width);
      listeners.resize.forEach(fn => fn({}));
      tick();
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps the named game, hints and feedback through toggles and resizes", async () => {
  const game = await boot();
  const mode = "←/→ players · Enter play · H guide";
  game.check(true, mode);
  const status = game.read("small-status");
  game.activate("Enter");
  game.resize(320);
  game.check(false, mode);
  expect(game.read("small-status")).toBe(status);
  game.press("h");
  game.check(false, "H/Escape close guide");
  game.press("Escape");
  game.press("v");
  expect(game.read("title")).toContain("High Contrast");
  for (let i = 0; i < 120; i++) game.tick();
  game.check(false, mode);
  game.activate(" ");
  game.check(true, mode);
  game.activate();
  game.resize(1280);
  game.check(false, mode);
  game.activate();
  game.check(true, mode);
});

it("preserves picker, score, pause confirmation and countdown against identical game inputs", async () => {
  async function play(toggle: boolean) {
    const game = await boot();
    const snapshots: unknown[] = [];
    function sample() {
      snapshots.push([game.read("score"), game.read("kitten-counts"), game.drawn()]);
    }
    game.press("1");
    game.press("Enter");
    if (toggle) game.activate("Enter");
    game.press("ArrowRight");
    game.check(!toggle, "←/→ choose · Enter confirm");
    sample();
    game.press("Enter");
    game.press("p");
    game.press("t");
    if (toggle) game.activate("Enter");
    game.tick();
    game.check(true, "Enter confirm · Escape cancel");
    sample();
    game.press("Escape");
    game.press("c");
    for (const digit of ["3", "2", "1"]) {
      if (toggle) game.activate(" ");
      game.tick();
      expect(game.drawn()).toContain(digit);
      sample();
      for (let i = 0; i < 63; i++) game.tick();
    }
    return snapshots;
  }
  expect(await play(true)).toEqual(await play(false));
});
