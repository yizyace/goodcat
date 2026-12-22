// Drives the real game through its public surface only: keyboard events in,
// canvas text and device storage out. Each boot() is a fresh page load.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { HELP_STORAGE_KEY } from "../src/helpPreference";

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

async function boot(storage = memoryStorage(), blocked = false) {
  const writes: string[] = [];
  const store = {
    ...storage,
    getItem(key: string) {
      if (blocked) throw Error("blocked");
      return storage.getItem(key);
    },
    setItem(key: string, value: string) {
      if (blocked) throw Error("blocked");
      if (key === HELP_STORAGE_KEY) writes.push(value);
      storage.setItem(key, value);
    },
  };
  const handlers: Record<string, (event: unknown) => void> = {};
  const attributes = new Map<string, string>();
  const button = element({
    hidden: true, disabled: true,
    setAttribute: (key: string, value: string) => attributes.set(key, value),
    addEventListener: (type: string, fn: (event: unknown) => void) => { handlers[type] = fn; },
  });
  const help = element();
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  const ctx = anything();
  const elements = new Map<string, unknown>();
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const win: any = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  win.localStorage = store;
  vi.stubGlobal("localStorage", store);
  elements.set("hint-toggle", button);
  elements.set("help", help);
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
    const run = nextFrame!;
    nextFrame = null;
    run((time += 16));
  }
  function press(key: string, options: Partial<KeyboardEvent> = {}) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, ...options, preventDefault: vi.fn() };
    listeners.keydown.forEach((fn) => fn(event));
    tick();
    listeners.keyup.forEach((fn) => fn(event));
    return event;
  }
  tick();

  function check(visible: boolean | null) {
    expect(button.hidden).toBe(visible === null);
    expect(button.disabled).toBe(visible === null);
    expect(help.hidden).toBe(visible === false);
    if (visible !== null) {
      expect(attributes.get("aria-pressed")).toBe(String(visible));
      expect(button.textContent).toBe(visible ? "Hints On" : "Hints Off");
    }
  }
  function start() {
    check(null);
    press("1");
    press("Enter");
    check(null);
    press("ArrowRight");
    press("Enter");
  }
  return {
    start, check, press, writes,
    tap() {
      const event = { pointerType: "touch", target: button };
      handlers.pointerdown?.(event);
      handlers.pointerup?.(event);
      handlers.click(event);
    },
    activate(key: string) {
      const event = press(key, { target: button });
      expect(event.preventDefault).not.toHaveBeenCalled();
      // Model native default activation after the game has handled the key.
      handlers.click({ target: button });
    },
    blur() { listeners.blur.forEach(fn => fn({})); },
    finishCountdown() { time += 3000; tick(); },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("gameplay hints", () => {
  it("starts with the named button hidden and disabled", () => {
    const html = readFileSync("index.html", "utf8");
    const tag = html.match(/<button[^>]*id="hint-toggle"[^>]*>/)?.[0];
    for (const attr of ['type="button"', 'aria-label="Hints"', "hidden", "disabled"]) {
      expect(tag).toContain(attr);
    }
  });

  it("keeps taps, H, native activation and reloads synchronized", async () => {
    const storage = memoryStorage();
    let game = await boot(storage);
    game.start();
    game.check(true);
    game.tap();
    game.check(false);
    game.tap();
    game.check(true);
    game.press("h");
    game.check(false);
    game.tap();
    game.check(true);
    game.activate("Enter");
    game.check(false);
    game.activate(" ");
    game.check(true);
    game.tap();
    expect(game.writes).toEqual(["false", "true", "false", "true", "false", "true", "false"]);
    expect(storage.data.get(HELP_STORAGE_KEY)).toBe("false");
    game = await boot(storage);
    game.start();
    game.check(false);
    game.press("H");
    game.check(true);
    expect(game.writes).toEqual(["true"]);
    game = await boot(storage);
    game.start();
    game.check(true);
    expect(game.writes).toEqual([]);
  });

  it("guards menus, pause, countdown, blur and return to title", async () => {
    const game = await boot();
    const { press, check, tap } = game;
    press("h");
    check(null);
    tap();
    press("Escape");
    game.start();
    check(true);
    press("h", { repeat: true });
    press("h", { ctrlKey: true });
    check(true);
    tap();
    press("p");
    check(null);
    tap();
    press("h");
    press("p");
    check(false);
    game.blur();
    check(null);
    press("c");
    check(null);
    tap();
    game.finishCountdown();
    check(false);
    press("Escape");
    check(null);
    game.start();
    check(false);
    press("p");
    press("r");
    check(null);
    press("Escape");
    press("t");
    check(null);
    press("Enter");
    check(null);
    game.start();
    check(false);
    expect(game.writes).toEqual(["false"]);
  });

  it("remains usable with blocked storage", async () => {
    const game = await boot(memoryStorage(), true);
    game.start();
    game.check(true);
    game.tap();
    game.check(false);
    game.press("h");
    game.check(true);
  });
});
