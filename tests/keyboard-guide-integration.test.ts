// Drives the real game through its registered window keyboard handlers, and
// watches browser-default handling alongside what the game draws.
import { afterEach, describe, expect, it, vi } from "vitest";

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

type Listener = (event: unknown) => void;
type Modifiers = Partial<{ repeat: boolean; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }>;

async function boot() {
  vi.resetModules();
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const listeners: Record<string, Listener[]> = {};
  let drawn: string[] = [];
  const ctx = anything({
    fillText: (text: string) => { drawn.push(String(text)); },
    measureText: () => ({ width: 10 }),
  });
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const elements = new Map<string, any>([["game", canvas]]);
  const byId = (id: string) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const add = (type: string, fn: Listener) => { (listeners[type] ??= []).push(fn); };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: add,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", {
    title: "Super Kitties",
    getElementById: byId,
    documentElement: element(),
    createElement: () => element(),
    addEventListener: add,
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: (time: number) => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { nextFrame = fn; return 1; });
  await import("../src/main");

  /** Advances in 20ms frames; `drawn` then holds the last frame only. */
  function play(ms = 20) {
    for (const end = time + ms; time < end;) {
      drawn = [];
      nextFrame((time += 20));
    }
  }
  function emit(type: string, event: unknown) {
    (listeners[type] ?? []).forEach((fn) => fn(event));
  }
  function event(key: string, modifiers: Modifiers) {
    return { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: vi.fn(), ...modifiers };
  }
  /** Returns whether the game prevented the browser default on keydown. */
  function down(key: string, modifiers: Modifiers = {}): boolean {
    const e = event(key, modifiers);
    emit("keydown", e);
    play();
    return e.preventDefault.mock.calls.length > 0;
  }
  function up(key: string) {
    emit("keyup", event(key, {}));
    play();
  }
  function press(key: string, modifiers: Modifiers = {}): boolean {
    const prevented = down(key, modifiers);
    up(key);
    return prevented;
  }
  play();
  return {
    down, up, press, play, data,
    get drawn() { return drawn; },
    get guide() { return drawn.includes("KEYBOARD GUIDE"); },
    get title() { return drawn.includes("How many players?") || drawn.includes("KEYBOARD GUIDE"); },
    get header(): string { return byId("title").textContent; },
    get hint(): string { return byId("small-title").textContent; },
    get status(): string { return byId("small-status").textContent; },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

async function openGuide(): Promise<Game> {
  const game = await boot();
  expect(game.press("h")).toBe(true);
  expectGuide(game);
  return game;
}

function expectGuide(game: Game) {
  expect(game.guide).toBe(true);
  expect(game.drawn).toContain("H or ESC: close guide");
  expect(game.drawn).not.toContain("How many players?");
  expect(game.hint).toContain("H/Escape close guide");
}

function expectPlainTitle(game: Game) {
  expect(game.guide).toBe(false);
  expect(game.drawn).toContain("How many players?");
  expect(game.hint).toContain("H guide");
}

/** The highlighted player count, read by confirming it and seeing which picker appears. */
function confirmedPlayers(game: Game): string | null {
  game.press("Enter");
  expect(game.drawn).toContain("PLAYER 1 — Choose your hero!");
  return game.data.get("goodcat.playerCount") ?? null;
}

const BROWSER_KEYS: [string, Modifiers?][] = [
  ["Tab"], ["Tab", { shiftKey: true }], ["F5"], ["F6"], ["F12"], ["Home"], ["End"], ["PageUp"], ["PageDown"],
  ["Backspace"], ["ContextMenu"], ["q"], ["z"], ["3"], ["/"], ["Shift", { shiftKey: true }],
  ["r", { ctrlKey: true }], ["l", { metaKey: true }],
];

const HELD_GAME_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " "];

describe("title keyboard guide: keys the game does not use", () => {
  it.each(BROWSER_KEYS)("leaves %s %o to the browser", async (key, modifiers) => {
    const game = await openGuide();
    expect(game.press(key, modifiers)).toBe(false);
    expectGuide(game);
  });

  it.each(["Tab", "F5", "Home", "End", "PageUp", "PageDown"])("leaves a repeated %s to the browser", async (key) => {
    const game = await openGuide();
    expect(game.down(key)).toBe(false);
    expect(game.down(key, { repeat: true })).toBe(false);
    game.up(key);
    expectGuide(game);
  });

  it("does not advance the game, and normal keys work after closing", async () => {
    const game = await openGuide();
    for (const [key, modifiers] of BROWSER_KEYS) game.press(key, modifiers);
    game.play(3_000);
    expectGuide(game);
    expect(game.press("h")).toBe(true);
    expectPlainTitle(game);
    expect(game.press("2")).toBe(true);
    expect(confirmedPlayers(game)).toBe("2");
  });
});

describe("title keyboard guide: game keys stay held back", () => {
  it.each(HELD_GAME_KEYS)("prevents %j, first and repeated, without leaving the guide", async (key) => {
    const game = await openGuide();
    expect(game.down(key)).toBe(true);
    expect(game.down(key, { repeat: true })).toBe(true);
    game.up(key);
    game.play(1_000);
    expectGuide(game);
  });

  it.each([["1", "ArrowRight", "1"], ["2", "ArrowLeft", "2"]])(
    "keeps the %s-player highlight when %s is pressed under the guide",
    async (chosen, arrow, expected) => {
      const game = await boot();
      game.press(chosen);
      game.press("h");
      for (const key of [arrow, "ArrowUp", "ArrowDown"]) expect(game.press(key)).toBe(true);
      expectGuide(game);
      game.press("Escape");
      expectPlainTitle(game);
      expect(confirmedPlayers(game)).toBe(expected);
    },
  );

  // Handled by the game before this change; none of them may reach the game screen.
  it.each(["w", "a", "s", "d", "W", "1", "2"])("keeps %s handled and inert", async (key) => {
    const game = await openGuide();
    expect(game.press(key)).toBe(true);
    expectGuide(game);
  });
});

describe("title keyboard guide: setting keys", () => {
  it.each([
    ["v", "High Contrast On", "High Contrast Off", "V contrast On", "V contrast Off"],
    ["f", "Low Flash On", "Low Flash Off", "F low flash On", "F low flash Off"],
    ["m", null, null, "M sound Off", "M sound On"],
  ] as const)("%s toggles its setting both ways and is handled", async (key, on, off, statusOn, statusOff) => {
    const game = await openGuide();
    expect(game.status).toContain(statusOff);
    expect(game.press(key)).toBe(true);
    expect(game.status).toContain(statusOn);
    if (on) expect(game.header).toBe(on);
    expectGuide(game);
    expect(game.press(key.toUpperCase())).toBe(true);
    expect(game.status).toContain(statusOff);
    if (off) expect(game.header).toBe(off);
    expectGuide(game);
  });

  it.each([
    ["j", "Music 90%"], ["u", "Effects 90%"],
  ])("%s lowers the volume and is handled", async (key, feedback) => {
    const game = await openGuide();
    expect(game.press(key)).toBe(true);
    expect(game.status).toContain(feedback);
    expectGuide(game);
  });

  it.each([
    ["j", "k", "Music"], ["u", "i", "Effects"],
  ])("%s then %s lowers and restores the volume", async (lower, raise, channel) => {
    const game = await openGuide();
    game.press(lower);
    game.press(lower);
    expect(game.status).toContain(`${channel} 80%`);
    expect(game.press(raise)).toBe(true);
    expect(game.status).toContain(`${channel} 90%`);
    expectGuide(game);
  });

  it("keeps a held volume key handled without stepping again", async () => {
    const game = await openGuide();
    expect(game.down("j")).toBe(true);
    expect(game.down("j", { repeat: true })).toBe(true);
    game.up("j");
    expect(game.status).toContain("Music 90%");
    expectGuide(game);
  });
});

describe.each(["h", "H", "Escape"])("title keyboard guide: closing with %s", (key) => {
  it("closes on a fresh press and is handled", async () => {
    const game = await openGuide();
    expect(game.press(key)).toBe(true);
    expectPlainTitle(game);
  });

  it("stays open on repeated keydowns, which are handled", async () => {
    const game = await openGuide();
    for (let i = 0; i < 3; i++) expect(game.down(key, { repeat: true })).toBe(true);
    expectGuide(game);
    game.up(key);
    expect(game.press(key)).toBe(true);
    expectPlainTitle(game);
  });
});
