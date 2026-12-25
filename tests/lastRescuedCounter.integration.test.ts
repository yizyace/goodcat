// Boots the real src/main.ts on a stubbed page, drives its key handlers and
// animation frames, and reads #kitten-counts. To arrange rescues it holds the
// game's own hero, kitten and power-up objects and places them; every rescue is
// made by the game itself. Names are read back from what the game draws.
import { afterEach, describe, expect, it, vi } from "vitest";
import { KITTEN_NAMES } from "../src/extras/kittenNames";

const push = Array.prototype.push;

afterEach(() => {
  Array.prototype.push = push;
  vi.useRealTimers();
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

type Point = { x: number; y: number };
type Kitten = Point & { vx: number; vy: number; wanderTimer: number; saved: boolean };
type Listener = (event: unknown) => void;

const STEP = 100;
/** Out of reach of a hero at the start position: no name, no rescue. */
const FAR: readonly Point[] = [
  { x: 60, y: 60 }, { x: 900, y: 60 }, { x: 60, y: 580 },
  { x: 900, y: 580 }, { x: 60, y: 320 }, { x: 900, y: 320 },
];
const counts = (rescued: number) => `Rescued: ${rescued} · Remaining: ${6 - rescued}`;
const home = (rescued: number, name: string) => `${counts(rescued)} · ${name} is home!`;

async function boot(heroKey: "sparks" | "luna" = "sparks") {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  let seed = 11;
  vi.spyOn(Math, "random").mockImplementation(() => (seed = (seed * 48271) % 2147483647) / 2147483647);

  let heroes: Point[] = [];
  let kittens: Kitten[] = [];
  let orbs: unknown[] = [];
  // The game reuses each array, so the first one seen is kept; the test runner's
  // own arrays may later be handed the same objects.
  // A plain override: a vi spy would call push itself and recurse.
  Array.prototype.push = function (this: any[], ...items: any[]) {
    const item = items[0];
    if (item && typeof item === "object") {
      if ("controls" in item && "label" in item) { if (!heroes.length) heroes = this; }
      else if ("wanderTimer" in item && "wiggle" in item && "held" in item) { if (!kittens.length) kittens = this; }
      else if (Object.keys(item).join() === "x,y,spawnTime") { if (!orbs.length) orbs = this; }
    }
    return push.apply(this, items);
  };

  const data = new Map<string, string>([["goodcat.lastHero.player1", heroKey]]);
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const listeners: Record<string, Listener[]> = {};
  let drawn: string[] = [];
  let translations: Point[] = [];
  const ctx = anything({
    fillText: (text: string) => { drawn.push(String(text)); },
    measureText: () => ({ width: 10 }),
    translate: (x: number, y: number) => { translations.push({ x, y }); },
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
    querySelector: () => element(),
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
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { if (fn.name === "frame") nextFrame = fn; return 1; });
  await import("../src/main");

  /** Where each kitten is held; applied before every frame. */
  let spots: Point[] = [...FAR];
  let orbAtHero = false;

  function frame() {
    drawn = [];
    translations = [];
    orbs.length = 0; // no power-ups unless the test asks for one
    if (orbAtHero) orbs.push({ x: heroes[0].x, y: heroes[0].y, spawnTime: time });
    orbAtHero = false;
    kittens.forEach((kitten, i) => Object.assign(kitten, spots[i], { vx: 0, vy: 0, wanderTimer: 1e9 }));
    vi.advanceTimersByTime(STEP);
    nextFrame((time += STEP));
  }
  const event = (key: string) => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  const down = (key: string) => (listeners.keydown ?? []).forEach((fn) => fn(event(key)));
  const up = (key: string) => (listeners.keyup ?? []).forEach((fn) => fn(event(key)));
  function press(key: string) { down(key); frame(); up(key); frame(); }
  const counter = (): string => String(byId("kitten-counts").textContent);

  function startGame() {
    spots = [...FAR];
    press("1");
    press("Enter");
    press("Enter");
    expect(heroes).toHaveLength(1);
    expect(kittens).toHaveLength(6);
    expect(byId("kitten-counts").hidden).toBe(false);
  }

  frame();
  startGame();

  const near = (dx: number, dy = 0): Point => ({ x: heroes[0].x + dx, y: heroes[0].y + dy });

  /** The label the game draws beside kitten `i` when only it is near the hero. */
  function nameOf(i: number): string {
    const before = spots;
    spots = [...FAR];
    spots[i] = near(100);
    frame();
    const names = drawn.filter((text) => KITTEN_NAMES.includes(text));
    expect(names, "exactly one name label beside the hero").toHaveLength(1);
    expect(kittens[i].saved).toBe(false);
    spots = before;
    frame();
    return names[0]!;
  }

  /** Puts kitten `i` on the hero so ordinary contact rescues it. */
  function rescue(i: number) {
    spots[i] = near(0);
    frame();
    expect(kittens[i].saved).toBe(true);
    spots[i] = FAR[i]!;
  }

  /** The boss is the thing with three stars in a row above it. */
  function bossAt(): Point | null {
    for (let i = 0; i + 2 < translations.length; i++) {
      const [a, b, c] = translations.slice(i, i + 3) as [Point, Point, Point];
      if (a.y === b.y && b.y === c.y && b.x - a.x === 18 && c.x - b.x === 18) return { x: b.x, y: b.y + 50 };
    }
    return null;
  }

  /** Keeps the hero on the boss until it is caught. */
  function catchBoss() {
    frame();
    for (let i = 0; i < 300; i++) {
      const boss = bossAt();
      if (!boss) break;
      Object.assign(heroes[0]!, boss, { vx: 0, vy: 0 });
      frame();
    }
    expect(bossAt(), "the boss was caught").toBeNull();
  }

  return {
    frame, press, down, up, counter, startGame, near, nameOf, rescue, catchBoss,
    get drawn() { return drawn; },
    get kittens() { return kittens; },
    place(i: number, point: Point) { spots[i] = point; },
    activatePower() { orbAtHero = true; frame(); },
  };
}

describe("last-rescued kitten in the counter line", () => {
  it("shows only the counts before any rescue", async () => {
    const game = await boot();
    expect(game.counter()).toBe(counts(0));
  });

  it("names a kitten walked into with the arrow keys and keeps it after its label is gone", async () => {
    const game = await boot();
    const name = game.nameOf(2);
    game.place(2, game.near(100));
    game.down("ArrowRight");
    for (let i = 0; i < 100 && !game.kittens[2]!.saved; i++) game.frame();
    game.up("ArrowRight");
    expect(game.kittens[2]!.saved).toBe(true);
    expect(game.counter()).toBe(home(1, name));

    for (let i = 0; i < 50; i++) game.frame();
    expect(game.drawn).not.toContain(name);
    expect(game.counter()).toBe(home(1, name));
  });

  it("replaces the name when another kitten is rescued", async () => {
    const game = await boot();
    const [first, second] = [game.nameOf(4), game.nameOf(1)];
    expect(second).not.toBe(first);
    game.rescue(4);
    expect(game.counter()).toBe(home(1, first));
    game.rescue(1);
    expect(game.counter()).toBe(home(2, second));
  });

  it("names the kitten rescued by Luna's power", async () => {
    const game = await boot("luna");
    const name = game.nameOf(3);
    game.place(3, game.near(0, 120)); // beyond contact, inside the moonlight
    game.frame();
    expect(game.counter()).toBe(counts(0));
    game.activatePower();
    expect(game.kittens.filter((k) => k.saved)).toEqual([game.kittens[3]]);
    expect(game.counter()).toBe(home(1, name));
  });

  it("names the last in rescue order when one power rescues two", async () => {
    const game = await boot("luna");
    const name = game.nameOf(5);
    game.place(5, game.near(0, -120));
    game.place(1, game.near(0, 120));
    game.activatePower();
    expect(game.kittens.filter((k) => k.saved)).toHaveLength(2);
    expect(game.counter()).toBe(home(2, name));
  });

  it("keeps the name through intermission and clears it when the next level starts", async () => {
    const game = await boot();
    const name = game.nameOf(0);
    for (const i of [5, 4, 3, 2, 1, 0]) game.rescue(i);
    expect(game.counter()).toBe(home(6, name));
    game.catchBoss();
    expect(game.counter()).toBe(home(6, name));

    for (let i = 0; i < 200 && game.counter() !== counts(0); i++) {
      expect(game.counter()).toBe(home(6, name));
      game.frame();
    }
    expect(game.counter()).toBe(counts(0));
    expect(game.drawn.some((text) => text.startsWith("Level 2 of"))).toBe(true);
  });

  it("clears the name on restart", async () => {
    const game = await boot();
    const name = game.nameOf(2);
    game.rescue(2);
    expect(game.counter()).toBe(home(1, name));
    game.press("p");
    game.press("r");
    game.press("Enter");
    expect(game.counter()).toBe(counts(0));
    game.press("p");
    for (let i = 0; i < 5; i++) game.frame();
    expect(game.counter()).toBe(counts(0));
  });

  it("clears the name in a new game after returning to the title", async () => {
    const game = await boot();
    const name = game.nameOf(2);
    game.rescue(2);
    expect(game.counter()).toBe(home(1, name));
    game.press("p");
    game.press("t");
    game.press("Enter");
    expect(game.drawn).toContain("How many players?");
    game.startGame();
    expect(game.counter()).toBe(counts(0));
  });
});
