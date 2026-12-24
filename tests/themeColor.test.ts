// The browser theme colour, read from the live <meta> of the real index.html
// while the real game is driven through its own key handlers. Only the canvas,
// audio and frame clock are faked, and Luna's moonlight is widened so that a run
// can get through every level.
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

const PURPLE = "#2a1d4a";
const DAY = "#cfeeff";
const NIGHT = "#16093a";
const SELECTOR = 'meta[name="theme-color"]';
const HERO_KEY = "goodcat.lastHero.player1";
const PAGE = readFileSync(new URL("../index.html", import.meta.url), "utf8");

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock("../src/gameplay");
});

/** Accepts any property access or call, for canvas and audio stubs. */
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

/** A fresh load of the real page and game. Scripts in the page are not run by jsdom. */
async function boot(initial: Record<string, string> = {}) {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let seed = 7;
  vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
  vi.doMock("../src/gameplay", async () => {
    const real = await vi.importActual<typeof import("../src/gameplay")>("../src/gameplay");
    return {
      ...real,
      activatePower: (...[id, now, kittens, origin, ms]: Parameters<typeof real.activatePower>) => {
        const power = real.activatePower(id, now, kittens, origin, ms);
        if (id === "luna") power.rescued.push(...real.rescueKittensInRadius(origin, kittens, Infinity));
        return power;
      },
    };
  });
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);

  const { window } = new JSDOM(PAGE, { url: "https://goodcat.invalid/" });
  const { document } = window;
  for (const [key, value] of Object.entries(initial)) window.localStorage.setItem(key, value);
  let drawn: string[] = [];
  let points: { x: number; y: number }[] = [];
  const context = anything({
    fillText: (text: string) => { drawn.push(String(text)); },
    measureText: () => ({ width: 10 }),
    translate: (x: number, y: number) => { points.push({ x, y }); },
  });
  window.HTMLCanvasElement.prototype.getContext = (() => context) as any;
  const matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(window, { matchMedia });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("localStorage", window.localStorage);
  vi.stubGlobal("location", window.location);
  vi.stubGlobal("HTMLElement", window.HTMLElement);
  vi.stubGlobal("matchMedia", matchMedia);
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: ((time: number) => void) | null = null;
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });

  const original = document.querySelector(SELECTOR);
  // Every write to the element, including one that repeats the current value.
  const observer = new window.MutationObserver(() => {});
  observer.observe(original ?? document.head, { attributes: true });

  await import("../src/main");

  function tick() {
    drawn = [];
    points = [];
    vi.advanceTimersByTime(16);
    const run = nextFrame!;
    nextFrame = null;
    run((time += 16));
  }
  const idle = (frames: number) => { for (let i = 0; i < frames; i++) tick(); };
  const send = (type: "keydown" | "keyup", key: string) =>
    window.dispatchEvent(new window.KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
  const down = (key: string) => send("keydown", key);
  const up = (key: string) => send("keyup", key);
  function press(key: string) { down(key); tick(); up(key); tick(); }
  const shows = (text: string) => drawn.some((d) => d.includes(text));

  /** The colour of the one theme-colour element, which must be the one the page loaded with. */
  function color(): string | null {
    const found = document.querySelectorAll(SELECTOR);
    expect(found, "theme-color elements in the page").toHaveLength(1);
    expect(found[0], "the element the page loaded with").toBe(original);
    expect(found[0]!.parentElement, "kept in <head>").toBe(document.head);
    return found[0]!.getAttribute("content");
  }

  /** The level on the canvas, so each check knows which screen the game is on. */
  function levelShown(): number | null {
    const label = drawn.find((d) => /^Level \d+ (🌙|☀️)$/u.test(d));
    return label ? Number(label.split(" ")[1]) : null;
  }

  /** Plays every level: walk into orbs for the kittens, then run down the boss. */
  function finishRun(eachFrame: () => void) {
    let hero = { x: 480, y: 320 };
    const held = new Set<string>();
    const steer = (keys: string[]) => {
      for (const k of [...held]) if (!keys.includes(k)) { up(k); held.delete(k); }
      for (const k of keys) if (!held.has(k)) { down(k); held.add(k); }
    };
    const route = [[40, 40], [920, 40], [920, 140], [40, 140], [40, 240], [920, 240], [920, 340], [40, 340], [40, 440], [920, 440], [920, 540], [40, 540], [40, 600], [920, 600]] as const;
    let stop = 0;
    for (let frame = 0; frame < 150_000 && !shows("Final score:"); frame++) {
      tick();
      eachFrame();
      // A hero is drawn at its position and then moved only by its little bob.
      const at = points.findLastIndex((p, i) => points[i + 1]?.x === 0 && Math.abs(points[i + 1]!.y) <= 2 && p.x > 0);
      if (at >= 0) hero = points[at]!;
      // The boss is the thing with three stars in a row above it.
      let boss: { x: number; y: number } | null = null;
      for (let i = 0; frame % 1200 < 600 && !boss && i + 2 < points.length; i++) {
        const [a, b, c] = [points[i]!, points[i + 1]!, points[i + 2]!];
        if (a.y === b.y && b.y === c.y && b.x - a.x === 18 && c.x - b.x === 18) boss = { x: b.x, y: b.y + 50 };
      }
      const [rx, ry] = route[stop]!;
      if (!boss && Math.hypot(rx - hero.x, ry - hero.y) < 24) stop = (stop + 1) % route.length;
      const target = boss ?? { x: rx, y: ry };
      const keys: string[] = [];
      if (target.x - hero.x > 6) keys.push("ArrowRight");
      if (hero.x - target.x > 6) keys.push("ArrowLeft");
      if (target.y - hero.y > 6) keys.push("ArrowDown");
      if (hero.y - target.y > 6) keys.push("ArrowUp");
      steer(keys);
    }
    steer([]);
    expect(shows("Final score:"), "the bot reached the score screen").toBe(true);
  }

  tick();
  return {
    color, press, tick, idle, shows, levelShown, finishRun,
    writes: () => observer.takeRecords().length,
    onTitle: () => shows("How many players?"),
    onSelection: () => shows("Choose your hero!"),
    /** Title to day level 1. */
    start(players: 1 | 2 = 1) {
      press(String(players));
      press("Enter");
      for (let i = 0; i < players; i++) press("Enter");
      expect(levelShown(), "in level 1").toBe(1);
    },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

function expectPaused(game: Game, expected: string) {
  game.writes();
  game.press("p");
  expect(game.shows("PAUSED")).toBe(true);
  game.idle(200);
  expect(game.color(), "while paused").toBe(expected);
}

/** Resumes with P, or with C and its countdown, and checks nothing was rewritten. */
function expectResumed(game: Game, key: "p" | "c", expected: string) {
  game.press(key);
  game.idle(220);
  expect(game.shows("PAUSED")).toBe(false);
  expect(game.color(), "after resuming").toBe(expected);
  expect(game.writes(), "theme-color writes over a pause and resume").toBe(0);
}

describe("theme-color in the real page", () => {
  it("is one purple element in the head, ahead of the game script", () => {
    const { document, Node } = new JSDOM(PAGE).window;
    const found = document.querySelectorAll(SELECTOR);
    expect(found).toHaveLength(1);
    expect(found[0]!.parentElement).toBe(document.head);
    expect(found[0]!.getAttribute("content")).toBe(PURPLE);
    const script = document.querySelector('script[src="/src/main.ts"]')!;
    expect(found[0]!.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("theme-color follows the game", () => {
  it("stays purple on the title and hero selection, without rewrites", async () => {
    const game = await boot();
    expect(game.onTitle()).toBe(true);
    expect(game.color()).toBe(PURPLE);
    game.writes();
    game.idle(100);
    game.press("Enter");
    expect(game.onSelection()).toBe(true);
    expect(game.color()).toBe(PURPLE);
    game.idle(100);
  });

  it.each([1, 2] as const)("turns light blue in a day level and survives pausing (%i players)", async (players) => {
    const game = await boot();
    game.start(players);
    expect(game.color()).toBe(DAY);
    game.writes();
    game.idle(100);
    expect(game.writes(), "theme-color writes while play goes on").toBe(0);
    for (const key of ["p", "c"] as const) {
      expectPaused(game, DAY);
      expectResumed(game, key, DAY);
    }
  });

  it.each<[string, string[]]>([
    ["Escape during play", ["Escape"]],
    ["a confirmed T from the pause menu", ["p", "t", "Enter"]],
  ])("returns to purple on leaving with %s, then day blue again", async (_name, keys) => {
    const game = await boot();
    game.start();
    expect(game.color()).toBe(DAY);
    for (const key of keys) game.press(key);
    expect(game.onTitle()).toBe(true);
    expect(game.color()).toBe(PURPLE);
    game.start();
    expect(game.color()).toBe(DAY);
  });

  it("stays day blue through a restart from pause", async () => {
    const game = await boot();
    game.start();
    for (const key of ["p", "r", "Enter"]) game.press(key);
    expect(game.levelShown()).toBe(1);
    expect(game.color()).toBe(DAY);
  });

  /** Plays on until night level 2 is on screen, using Luna's widened moonlight. */
  async function bootAtNight() {
    const game = await boot({ [HERO_KEY]: "luna" });
    game.start();
    const reached = new Error("night");
    try {
      game.finishRun(() => { if (game.levelShown() === 2) throw reached; });
    } catch (error) {
      if (error !== reached) throw error;
    }
    expect(game.levelShown()).toBe(2);
    return game;
  }

  it("turns dark blue in a night level and survives pausing", async () => {
    const game = await bootAtNight();
    expect(game.color()).toBe(NIGHT);
    for (const key of ["p", "c"] as const) {
      expectPaused(game, NIGHT);
      expectResumed(game, key, NIGHT);
    }
  }, 60_000);

  it.each<[string, string[], string]>([
    ["Escape", ["Escape"], PURPLE],
    ["a confirmed T", ["p", "t", "Enter"], PURPLE],
    ["a restart", ["p", "r", "Enter"], DAY],
  ])("leaves the night colour behind after %s", async (_name, keys, expected) => {
    const game = await bootAtNight();
    for (const key of keys) game.press(key);
    expect(game.color()).toBe(expected);
  }, 60_000);

  it("matches every level of a whole run, then the score screen, title and next game", async () => {
    const game = await boot({ [HERO_KEY]: "luna" });
    game.start();
    const levels = new Set<number>();
    const seen = [game.color()];
    game.writes();
    let writes = 0;
    let wrong: string | null = null;
    game.finishRun(() => {
      const level = game.levelShown();
      const now = game.color();
      writes += game.writes();
      if (now !== seen.at(-1)) seen.push(now);
      if (level === null) return;
      levels.add(level);
      // The intermission keeps the colour of the level just finished.
      const expected = level % 2 === 0 ? NIGHT : DAY;
      if (now !== expected) wrong ??= `level ${level} showed ${now}`;
    });
    expect(wrong).toBeNull();
    expect([...levels]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(seen).toEqual([DAY, NIGHT, DAY, NIGHT, DAY, NIGHT, DAY, PURPLE]);
    expect(writes, "one write for each change of colour").toBe(seen.length - 1);

    expect(game.color()).toBe(PURPLE);
    game.press("Enter"); // submit the initials
    expect(game.shows("Final score:")).toBe(true);
    expect(game.color()).toBe(PURPLE);
    game.press("Enter");
    expect(game.onTitle()).toBe(true);
    expect(game.color()).toBe(PURPLE);
    game.start();
    expect(game.color()).toBe(DAY);
  }, 120_000);
});
