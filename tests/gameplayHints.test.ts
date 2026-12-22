// Drives the real game through its public surface only: keyboard events in,
// canvas text and device storage out. Each boot() is a fresh page load.
import { afterEach, describe, expect, it, vi } from "vitest";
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


async function boot(storage = memoryStorage()) {
  vi.resetModules();
  const writes = vi.spyOn(storage, "setItem");
  const saved = () => writes.mock.calls.filter(([key]) => key === HELP_STORAGE_KEY).map(([, value]) => value);
  let click!: () => void;
  let pressed = "";
  const button = element({
    hidden: true,
    addEventListener(type: string, handler: () => void) {
      if (type === "click") click = handler;
    },
    setAttribute(name: string, value: string) {
      if (name === "aria-pressed") pressed = value;
    },
  });
  const help = element();
  const footer = element({ getBoundingClientRect: () => ({ top: 510 }) });
  const app = element();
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
  elements.set("hints-toggle", button);
  elements.set("help", help);
  elements.set("game-footer", footer);
  elements.set("app", app);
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
  vi.stubGlobal("innerWidth", 320);
  vi.stubGlobal("innerHeight", 568);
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
  function press(key: string, options: Partial<KeyboardEvent> = {}) {
    const event = { key, target: null, ...options, preventDefault: vi.fn() };
    listeners.keydown.forEach(fn => fn(event));
    tick();
    listeners.keyup.forEach(fn => fn(event));
    return event.preventDefault;
  }
  tick();
  return {
    press, tick, button, click, saved, app,
    screen: () => drawn.join(" "),
    start() { press("1"); press("Enter"); press("Enter"); },
    active(visible: boolean) {
      expect(button.hidden).toBe(false);
      expect(help.hidden).toBe(!visible);
      expect(pressed).toBe(String(visible));
    },
    inactive() {
      expect(button.hidden).toBe(true);
      expect(help.hidden).toBe(false);
      const before = saved();
      click();
      expect(saved()).toEqual(before);
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps click, H and native keyboard activation synchronized", async () => {
  const game = await boot();
  game.start();
  game.active(true);
  game.click();
  game.active(false);
  expect(game.app.style.inset).toMatch(/ 66px$/);
  const focus = { target: game.button };
  for (const flag of ["repeat", "altKey", "ctrlKey", "metaKey", "shiftKey"]) {
    game.press("h", { ...focus, [flag]: true });
  }
  expect(game.saved()).toEqual(["false"]);
  game.press("H", focus);
  game.active(true);
  for (const key of [" ", "Enter"]) {
    expect(game.press(key, focus)).not.toHaveBeenCalled();
    game.click(); // Native default action in a browser
    game.active(key === "Enter");
  }
  expect(game.saved()).toEqual(["false", "true", "false", "true"]);
});

it("restores each choice on reload", async () => {
  const data = new Map<string, string>();
  for (const visible of [true, false, true]) {
    const game = await boot(memoryStorage(data));
    game.inactive();
    game.start();
    game.active(visible);
    game.click();
    expect(data.get(HELP_STORAGE_KEY)).toBe(String(!visible));
  }
});

it("still toggles with blocked storage", async () => {
  const blocked = () => { throw new Error("blocked"); };
  const game = await boot({ ...memoryStorage(), getItem: blocked, setItem: blocked });
  game.start();
  game.click();
  game.active(false);
  game.press("h");
  game.active(true);
});

it("preserves guide, picker, pause, countdown and both title exits", async () => {
  const game = await boot();
  const { press, inactive, active } = game;
  inactive();
  press("h");
  expect(game.screen()).toContain("close guide");
  inactive();
  press("Escape");
  press("ArrowRight");
  press(" ");
  expect(game.screen()).toContain("PLAYER 1");
  inactive();
  press("Escape");
  game.start();
  game.click();
  active(false);
  press("p", { target: game.button });
  inactive();
  press("h");
  press("p");
  active(false);
  press("p");
  press("c");
  inactive();
  press("h");
  for (let i = 0; i < 195; i++) game.tick();
  active(false);
  press("Escape");
  inactive();
  game.start();
  active(false);
  press("p");
  press("r");
  expect(game.screen()).toContain("Restart?");
  inactive();
  press("Escape");
  press("t");
  expect(game.screen()).toContain("Return to title?");
  inactive();
  press("Enter");
  inactive();
  game.start();
  active(false);
  expect(game.saved()).toEqual(["false"]);
});
