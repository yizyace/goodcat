// Full screen shortcut (G). Drives the real game: keyboard events in, the browser
// full screen calls and canvas drawing out. Each boot() is a fresh page load.
// The full screen functions are stand-ins; no real browser is asked.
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

type Refusal = "none" | "reject" | "throw";
type KeyExtra = Partial<{ repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; target: unknown }>;

async function boot(refusal: Refusal = "none") {
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 1000;
  let drawn: string[] = [];
  let seed = 1;
  vi.spyOn(Math, "random").mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  vi.stubGlobal("performance", { now: () => time });

  const record = (name: string) => (...args: unknown[]) => {
    drawn.push(name + " " + args.map((a) => (typeof a === "number" || typeof a === "string" ? String(a) : "-")).join(","));
  };
  const ctx = anything(Object.fromEntries(
    ["fillText", "fillRect", "arc", "ellipse", "translate", "moveTo", "lineTo", "drawImage"].map((n) => [n, record(n)]),
  ));
  const elements = new Map<string, any>();
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  };
  const win: any = {
    localStorage: storage,
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };

  // Plain functions, not vi.fn(): a spy observes returned promises, which would
  // hide an unhandled rejection from the test runner.
  const calls = { request: 0, exit: 0 };
  function answer(): Promise<void> {
    if (refusal === "throw") throw new Error("full screen refused");
    if (refusal === "reject") return Promise.reject(new Error("full screen refused"));
    return Promise.resolve();
  }
  const doc: any = {
    fullscreenElement: null,
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    createElement: () => element(),
    addEventListener() {},
    exitFullscreen(this: unknown) {
      // Browsers throw "Illegal invocation" when the receiver is wrong.
      if (this !== doc) throw new TypeError("Illegal invocation");
      calls.exit++;
      return answer();
    },
  };
  doc.documentElement = element({
    requestFullscreen(this: unknown) {
      if (this !== doc.documentElement) throw new TypeError("Illegal invocation");
      calls.request++;
      return answer();
    },
  });

  class FakeElement {
    tagName: string;
    isContentEditable: boolean;
    constructor(tagName = "DIV", isContentEditable = false) {
      this.tagName = tagName;
      this.isContentEditable = isContentEditable;
    }
  }
  vi.stubGlobal("window", win);
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("document", doc);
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

  function tick(ms = 16) {
    drawn = [];
    const run = nextFrame!;
    nextFrame = null;
    run((time += ms));
  }
  function dispatch(type: "keydown" | "keyup", key: string, extra: KeyExtra = {}) {
    const event = {
      key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null,
      defaultPrevented: false,
      preventDefault() { event.defaultPrevented = true; },
      ...extra,
    };
    listeners[type].forEach((fn) => fn(event));
    return event;
  }
  const down = (key: string, extra?: KeyExtra) => dispatch("keydown", key, extra);
  const up = (key: string) => dispatch("keyup", key);
  function press(key: string, extra?: KeyExtra) {
    const event = down(key, extra);
    tick();
    up(key);
    return event;
  }
  tick();

  return {
    calls, tick, down, up, press,
    blur() { listeners.blur?.forEach((fn) => fn({})); },
    setFullscreen(on: boolean) { doc.fullscreenElement = on ? doc.documentElement : null; },
    element: (tag: string, editable = false) => new FakeElement(tag, editable),
    frame: () => drawn.join("\n"),
    text: () => drawn.filter((d) => d.startsWith("fillText")).join("\n"),
    score: () => String(elements.get("score")?.textContent),
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

/** Lets a refused promise surface as an unhandled rejection, which fails the run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function startPlay(game: Game, players: 1 | 2 = 1) {
  game.press(String(players));
  game.press("Enter");
  for (let i = 0; i < players; i++) game.press("Enter");
  expect(game.text()).toContain("Level 1 ");
}

const screens: [string, (game: Game) => void][] = [
  ["title screen", () => {}],
  ["solo play", (g) => startPlay(g)],
  ["two-player play", (g) => startPlay(g, 2)],
  ["paused play", (g) => { startPlay(g); g.press("p"); }],
  ["resume countdown", (g) => { startPlay(g); g.press("p"); g.press("c"); }],
];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each(screens)("full screen shortcut on the %s", (_name, arrange) => {
  async function ready() {
    const game = await boot();
    arrange(game);
    return game;
  }

  it.each(["g", "G"])("enters with %s and exits on the next press", async (key) => {
    const game = await ready();
    const event = game.press(key);
    expect(game.calls).toEqual({ request: 1, exit: 0 });
    expect(event.defaultPrevented).toBe(true);
    game.setFullscreen(true);
    game.press(key);
    expect(game.calls).toEqual({ request: 1, exit: 1 });
  });

  it("counts a held key once and toggles again after release", async () => {
    const game = await ready();
    game.down("g");
    game.setFullscreen(true);
    game.down("g", { repeat: true });
    game.down("g", { repeat: true });
    game.down("g");
    expect(game.calls).toEqual({ request: 1, exit: 0 });
    game.up("g");
    game.down("g");
    game.down("g", { repeat: true });
    expect(game.calls).toEqual({ request: 1, exit: 1 });
  });

  it("follows the browser state when full screen was left without the key", async () => {
    const game = await ready();
    game.press("g");
    game.setFullscreen(true);
    game.setFullscreen(false); // e.g. the browser's own Escape
    game.press("g");
    expect(game.calls).toEqual({ request: 2, exit: 0 });
  });
});

describe("full screen shortcut guards", () => {
  it.each(["ctrlKey", "metaKey", "altKey", "shiftKey"] as const)("ignores G with %s", async (modifier) => {
    const game = await boot();
    for (const fullscreen of [false, true]) {
      game.setFullscreen(fullscreen);
      const event = game.press("g", { [modifier]: true });
      expect(event.defaultPrevented).toBe(false);
    }
    expect(game.calls).toEqual({ request: 0, exit: 0 });
  });

  it.each([["INPUT", false], ["TEXTAREA", false], ["SELECT", false], ["DIV", true]] as const)(
    "ignores G typed into %s (contenteditable %s)",
    async (tag, editable) => {
      const game = await boot();
      const event = game.press("g", { target: game.element(tag, editable) });
      expect(game.calls).toEqual({ request: 0, exit: 0 });
      expect(event.defaultPrevented).toBe(false);
    },
  );

  it("does nothing on the hero picker", async () => {
    const game = await boot();
    game.press("1");
    game.press("Enter");
    game.press("g");
    expect(game.calls).toEqual({ request: 0, exit: 0 });
  });

  it("is re-armed when the window loses focus while G is held", async () => {
    const game = await boot();
    game.down("g");
    game.blur(); // the keyup never arrives
    game.down("g");
    expect(game.calls.request).toBe(2);
  });

  it("is not re-armed by releasing a different key", async () => {
    const game = await boot();
    game.down("g");
    game.press("w");
    game.down("g");
    expect(game.calls.request).toBe(1);
  });

  it("is released by an uppercase keyup after a lowercase keydown", async () => {
    const game = await boot();
    game.down("g");
    game.up("G");
    game.down("g");
    expect(game.calls.request).toBe(2);
  });
});

/** Plays a scripted session and returns every frame drawn, with or without G. */
async function session(arrange: (game: Game) => void, useG: boolean, refusal: Refusal = "none") {
  const game = await boot(refusal);
  arrange(game);
  const frames: string[] = [];
  const run = (count: number) => {
    for (let i = 0; i < count; i++) { game.tick(50); frames.push(game.frame(), game.score()); }
  };
  const toggle = async (fullscreen: boolean) => {
    if (!useG) return;
    game.setFullscreen(fullscreen);
    expect(() => game.down("g")).not.toThrow();
    game.up("g");
    await settle();
  };
  game.down("ArrowRight");
  run(10);
  await toggle(false);
  run(40);
  await toggle(true);
  run(40);
  game.up("ArrowRight");
  run(5);
  return { frames, calls: game.calls };
}

describe.each(screens)("gameplay around the full screen shortcut on the %s", (_name, arrange) => {
  it.each<[string, Refusal]>([
    ["granted", "none"],
    ["rejected", "reject"],
    ["throwing", "throw"],
  ])("draws the same frames and score when requests are %s", async (_label, refusal) => {
    const without = await session(arrange, false);
    const withG = await session(arrange, true, refusal);
    expect(withG.calls).toEqual({ request: 1, exit: 1 });
    expect(withG.frames).toEqual(without.frames);
  });
});

describe("after a refused request", () => {
  it.each(["reject", "throw"] as const)("keeps working when the browser will %s", async (refusal) => {
    const game = await boot(refusal);
    startPlay(game);
    game.press("g");
    await settle();
    game.press("g");
    await settle();
    expect(game.calls.request).toBe(2);
    game.press("p");
    expect(game.text()).toContain("P: resume");
    game.press("p");
    expect(game.text()).not.toContain("P: resume");
  });
});
