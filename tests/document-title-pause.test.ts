// The browser tab title follows the pause state. These boot the real app and
// drive it with keys, focus events and frames, on a fake clock and DOM.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const TITLE = "Super Kitties — Kitty Rescue!";
const PAUSED = `Paused ${TITLE}`;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Accepts any property access or call, for canvas, audio and DOM stubs. */
function anything(own: Record<string | symbol, unknown> = {}): any {
  return new Proxy(function () {} as any, {
    get(_t, key) {
      if (key in own) return own[key];
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === "then") return undefined;
      return (own[key] = anything());
    },
    set(_t, key, value) { own[key] = value; return true; },
    apply: () => anything(),
    construct: () => anything(),
  });
}

async function boot() {
  vi.resetModules();
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  let drawn: string[] = [];
  const context = anything({ fillText: (text: unknown) => { drawn.push(String(text)); } });
  const canvas = element({ width: 960, height: 640, getContext: () => context });
  const listen = (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); };
  const page = {
    title: TITLE,
    getElementById: (id: string) => id === "game" ? canvas : element({ style: {} }),
    documentElement: element(),
    createElement: () => element(),
    addEventListener: listen,
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: listen,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: (time: number) => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { nextFrame = fn; return 1; });
  await import("../src/main");

  const emit = (type: string, event: unknown = {}) => { listeners[type]?.forEach((fn) => fn(event)); };
  const keyEvent = (key: string, repeat = false) => ({ key, repeat, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  /** Runs frames for `ms`; `drawn` then holds the text of the last one. */
  function play(ms: number) {
    for (const end = time + ms; time < end;) {
      drawn = [];
      nextFrame((time += 20));
    }
  }
  const down = (key: string, repeat = false) => emit("keydown", keyEvent(key, repeat));
  const up = (key: string) => emit("keyup", keyEvent(key));
  function press(key: string) { down(key); play(20); up(key); play(20); }
  play(20);
  return { emit, play, press, down, up, title: () => page.title, drawn: () => drawn };
}

it("starts from the title that index.html declares", () => {
  expect(readFileSync(new URL("../index.html", import.meta.url), "utf8")).toContain(`<title>${TITLE}</title>`);
});

describe.each([["solo", ["1", "Enter", "Enter"]], ["co-op", ["2", "Enter", "Enter", "Enter"]]])("tab title in a %s game", (_mode, keys) => {
  async function playing() {
    const game = await boot();
    for (const key of keys) game.press(key);
    expect(game.drawn()).not.toContain("PAUSED");
    expect(game.title()).toBe(TITLE);
    return game;
  }
  async function paused() {
    const game = await playing();
    game.press("p");
    expect(game.title()).toBe(PAUSED);
    expect(game.drawn()).toContain("PAUSED");
    return game;
  }

  it.each(["p", "P"])("follows %s at once, both ways", async (p) => {
    const game = await playing();
    game.down(p);
    expect(game.title()).toBe(PAUSED);
    game.up(p);
    game.down(p);
    expect(game.title()).toBe(TITLE);
  });

  it("does not flicker while P is held, or pile up prefixes", async () => {
    const game = await playing();
    game.down("p");
    game.down("p", true);
    game.down("p", true);
    expect(game.title()).toBe(PAUSED);
    game.up("p");
    game.emit("blur");
    expect(game.title()).toBe(PAUSED);
    for (let i = 0; i < 3; i++) { game.press("p"); game.press("p"); }
    expect(game.title()).toBe(PAUSED);
    game.press("p");
    expect(game.title()).toBe(TITLE);
  });

  it("is prefixed by losing focus, and regaining it changes nothing", async () => {
    const game = await playing();
    game.emit("blur");
    expect(game.title()).toBe(PAUSED);
    game.play(5_000);
    game.emit("focus");
    game.emit("visibilitychange");
    game.play(5_000);
    expect(game.title()).toBe(PAUSED);
    expect(game.drawn()).toContain("PAUSED");
    game.press("p");
    expect(game.title()).toBe(TITLE);
  });

  it("stays prefixed through 3, 2 and 1, and clears when the countdown ends", async () => {
    const game = await paused();
    game.down("c");
    expect(game.title()).toBe(PAUSED);
    game.up("c");
    for (const [ms, digit] of [[500, "3"], [1_000, "2"], [1_000, "1"]] as const) {
      game.play(ms);
      expect(game.drawn()).toContain(digit);
      expect(game.title()).toBe(PAUSED);
    }
    game.play(400); // 2.9 s of 3
    expect(game.title()).toBe(PAUSED);
    game.play(200);
    expect(game.title()).toBe(TITLE);
    expect(game.drawn()).not.toContain("PAUSED");
  });

  it.each(["p", "blur"])("stays prefixed when %s cancels the countdown", async (cancel) => {
    const game = await paused();
    game.press("c");
    game.play(1_000);
    if (cancel === "blur") game.emit("blur"); else game.press(cancel);
    game.play(5_000);
    expect(game.drawn()).toContain("PAUSED");
    expect(game.title()).toBe(PAUSED);
  });

  it("starts a confirmed restart paused and prefixed", async () => {
    const game = await paused();
    game.press("r");
    expect(game.title()).toBe(PAUSED);
    game.down("Enter");
    expect(game.title()).toBe(PAUSED);
    game.up("Enter");
    game.play(5_000);
    expect(game.drawn()).toContain("PAUSED");
    expect(game.title()).toBe(PAUSED);
    game.press("p");
    expect(game.title()).toBe(TITLE);
  });

  it("clears on a confirmed return to the title screen, and stays clear", async () => {
    const game = await paused();
    game.press("t");
    expect(game.title()).toBe(PAUSED);
    game.down("Enter");
    expect(game.title()).toBe(TITLE);
    game.up("Enter");
    game.press("p");
    game.emit("blur");
    game.play(1_000);
    expect(game.title()).toBe(TITLE);
    for (const key of keys) game.press(key);
    expect(game.title()).toBe(TITLE);
    game.press("p");
    expect(game.title()).toBe(PAUSED);
  });

  it.each(["r", "t"])("stays prefixed while the %s prompt is cancelled or ignores keys", async (choice) => {
    const game = await paused();
    for (const cancel of ["Escape", "blur"]) {
      game.press(choice);
      game.press("p");
      game.press("c");
      expect(game.title()).toBe(PAUSED);
      if (cancel === "blur") game.emit("blur"); else game.press(cancel);
      game.play(4_000);
      expect(game.drawn()).toContain("PAUSED");
      expect(game.title()).toBe(PAUSED);
    }
  });
});

it("is never prefixed by P or blur on the menus", async () => {
  const game = await boot();
  for (const key of ["p", "c", "2", "Enter", "p"]) {
    game.press(key);
    game.emit("blur");
    expect(game.title()).toBe(TITLE);
  }
});
