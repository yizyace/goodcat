// Drives the real src/main.ts through its window key handlers and animation
// frames, and watches the role=status element declared in index.html. To reach
// the last kitten deterministically the harness holds the game's own hero and
// kitten objects: it marks the others saved and keeps the last one in place.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = Array.prototype.push;

afterEach(() => {
  Array.prototype.push = push;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** Opening tags of index.html that carry role="status". */
const statusTags = [...html.matchAll(/<[a-z][^<>]*\srole\s*=\s*["']status["'][^<>]*>/gi)].map((m) => m[0]);
const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1];
/** The last-kitten node: the one named for it, or the only status on the page. */
const statusTag = statusTags.find((tag) => /kitten|cue/i.test(attribute(tag, "id") ?? "")) ?? (statusTags.length === 1 ? statusTags[0] : undefined);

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
const DISTANCE = 200;
/** Screen angles in degrees; y grows downwards. */
const DIRECTIONS = [
  ["right", 0], ["down and right", 45], ["down", 90], ["down and left", 135],
  ["left", 180], ["up and left", 225], ["up", 270], ["up and right", 315],
] as const;
const said = (direction: string) => `Last kitten: ${direction}`;

async function boot() {
  expect(statusTag, "index.html declares a role=status element for the last kitten").toBeDefined();
  const statusId = attribute(statusTag!, "id");
  expect(statusId, "the status element has a stable id").toBeTruthy();

  vi.resetModules();
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  // Mid-range: kittens, boss and orbs are placed the same way every run.
  let seed = 11;
  vi.spyOn(Math, "random").mockImplementation(() => (seed = (seed * 48271) % 2147483647) / 2147483647);

  // The game keeps its heroes, kittens and orbs in arrays; remember which ones.
  let heroes: Point[] = [];
  let kittens: Kitten[] = [];
  let orbs: unknown[] = [];
  // A plain override: a vi spy would call push itself and recurse.
  Array.prototype.push = function (this: any[], ...items: any[]) {
    const item = items[0];
    if (item && typeof item === "object") {
      if ("controls" in item && "label" in item) heroes = this;
      else if ("wanderTimer" in item && "wiggle" in item && "held" in item) kittens = this;
      else if (Object.keys(item).join() === "x,y,spawnTime") orbs = this;
    }
    return push.apply(this, items);
  };

  /** Every value the game writes to the status, with the time of the write. */
  const writes: { at: number; text: string }[] = [];
  let statusText = "";
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const listeners: Record<string, Listener[]> = {};
  let drawn: string[] = [];
  let arrows: number[] = [];
  let rotation = 0;
  const context: Record<string | symbol, unknown> = {
    fillText: (text: string) => { drawn.push(String(text)); },
    measureText: () => ({ width: 10 }),
    rotate: (angle: number) => { rotation = angle; },
  };
  context.fill = () => { if (context.fillStyle === "#ffe66d") arrows.push(rotation); };
  const ctx = anything(context);
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const status = element();
  const statusProxy = new Proxy(status, {
    get: (target, key) => (key === "textContent" || key === "innerText" ? statusText : target[key]),
    set: (target, key, value) => {
      if (key === "textContent" || key === "innerText") { statusText = String(value ?? ""); writes.push({ at: time, text: statusText }); }
      else target[key] = value;
      return true;
    },
  });
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const elements = new Map<string, any>([["game", canvas], [statusId!, statusProxy]]);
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
    querySelector: (selector: string) => (selector.includes(statusId!) || /role=.?status/.test(selector) ? statusProxy : element()),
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

  /** Where the last kitten is held, once there is only one. */
  let place: (() => Point) | null = null;
  let last: Kitten;

  function frame() {
    drawn = [];
    arrows = [];
    orbs.length = 0; // no power-ups: nothing but the test rescues a kitten
    if (place) Object.assign(last, place(), { vx: 0, vy: 0, wanderTimer: 1e9 });
    nextFrame((time += STEP));
  }
  function play(ms: number) {
    for (const end = time + ms; time < end;) frame();
  }
  const event = (key: string) => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  function down(key: string) { (listeners.keydown ?? []).forEach((fn) => fn(event(key))); frame(); }
  function up(key: string) { (listeners.keyup ?? []).forEach((fn) => fn(event(key))); frame(); }
  function press(key: string) { down(key); up(key); }

  function aim(degrees: number) {
    const radians = (degrees * Math.PI) / 180;
    place = () => ({ x: heroes[0].x + Math.cos(radians) * DISTANCE, y: heroes[0].y + Math.sin(radians) * DISTANCE });
  }

  frame();
  press("1");
  press("Enter");
  press("Enter");
  expect(heroes).toHaveLength(1);
  expect(kittens).toHaveLength(6);

  return {
    frame, play, down, up, press, aim, writes,
    get time() { return time; },
    get status() { return statusText; },
    get arrows() { return arrows; },
    get drawn() { return drawn; },
    get hero() { return heroes[0]; },
    get announced() { return writes.filter((w) => w.text !== ""); },
    /** Leaves one kitten, held in the given direction from the hero. */
    leaveOne(degrees = 0) {
      last = kittens[kittens.length - 1];
      for (const kitten of kittens) if (kitten !== last) kitten.saved = true;
      aim(degrees);
    },
    pin(point: Point) { place = () => point; },
    /** Puts the last kitten on the hero, so the game's own rescue catches it. */
    rescue() {
      place = () => ({ x: heroes[0].x, y: heroes[0].y });
      frame();
      expect(last.saved).toBe(true);
    },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

/** Starts a run whose last kitten has just been announced. */
async function announced(degrees = 0): Promise<Game> {
  const game = await boot();
  game.leaveOne(degrees);
  game.play(5000);
  expect(game.announced).toHaveLength(1);
  return game;
}

describe("last-kitten status element", () => {
  it("is a role=status that is hidden visually but not from assistive technology", () => {
    expect(statusTag).toBeDefined();
    const tag = statusTag!;
    expect(tag).not.toMatch(/\shidden(\s|=|>|\/)/i);
    expect(attribute(tag, "aria-hidden")).not.toBe("true");
    expect(attribute(tag, "aria-live") ?? "polite").toBe("polite");

    const names = [attribute(tag, "id"), ...(attribute(tag, "class")?.split(/\s+/) ?? [])];
    const rules = [...html.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selector]) => names.some((n, i) => n && new RegExp(`${i ? "\\." : "#"}${n}(?![\\w-])`).test(selector)))
      .map(([, , body]) => body);
    const css = [...rules, attribute(tag, "style") ?? ""].join(";");
    expect(css).not.toMatch(/display\s*:\s*none|visibility\s*:\s*(hidden|collapse)/);
    expect(css).toMatch(/clip(-path)?\s*:|(left|top)\s*:\s*-\d{3,}|opacity\s*:\s*0(?![.\d])/);
  });
});

describe("last-kitten announcements in the real game", () => {
  it("is silent until the arrow appears, then names the direction once", async () => {
    const game = await boot();
    game.play(1000);
    expect(game.announced).toEqual([]);
    game.leaveOne(0);
    game.play(5000 - STEP);
    expect(game.arrows).toEqual([]);
    expect(game.status).toBe("");
    game.frame();
    expect(game.arrows).toEqual([0]);
    expect(game.status).toBe(said("right"));

    const count = game.writes.length;
    game.play(6000);
    expect(game.writes).toHaveLength(count);
    expect(game.arrows).toEqual([0]);
  });

  it.each(DIRECTIONS)("announces %s", async (direction, degrees) => {
    const game = await announced(degrees);
    expect(game.status).toBe(said(direction));
  });

  it("announces a change at once when two seconds have already passed", async () => {
    const game = await announced();
    game.play(3000);
    game.aim(90);
    game.frame();
    expect(game.status).toBe(said("down"));
    expect(game.arrows).toEqual([Math.PI / 2]);
  });

  it("holds an early change until exactly two seconds after the last announcement", async () => {
    const game = await announced();
    const first = game.time;
    game.play(500);
    game.aim(90);
    game.play(1500 - STEP);
    expect(game.status).toBe(said("right"));
    expect(game.arrows, "the arrow itself turns at once").toEqual([Math.PI / 2]);
    game.frame();
    expect(game.announced.at(-1)).toEqual({ at: first + 2000, text: said("down") });
  });

  it("announces only the newest of several early changes", async () => {
    const game = await announced();
    const first = game.time;
    game.play(500);
    game.aim(90);
    game.play(500);
    game.aim(180);
    game.play(3000);
    expect(game.announced.slice(1)).toEqual([{ at: first + 2000, text: said("left") }]);
  });

  it("says nothing when the direction returns before the interval ends", async () => {
    const game = await announced();
    const count = game.writes.length;
    game.play(500);
    game.aim(90);
    game.play(500);
    game.aim(0);
    game.play(3000);
    expect(game.writes).toHaveLength(count);
  });

  it("spaces successive changes at least two seconds apart", async () => {
    const game = await announced();
    for (const degrees of [90, 180, 270, 0, 90, 180]) {
      game.aim(degrees);
      game.play(700);
    }
    game.play(2000);
    const times = game.announced.map((w) => w.at);
    expect(times.length).toBeGreaterThan(2);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(2000);
    expect(game.status).toBe(said("left"));
  });

  it("follows the hero moving with the arrow keys", async () => {
    const game = await boot();
    const start = { x: game.hero.x, y: game.hero.y };
    game.leaveOne();
    game.pin({ x: start.x + DISTANCE, y: start.y });
    game.play(5000);
    expect(game.status).toBe(said("right"));

    game.down("ArrowUp");
    for (let i = 0; i < 100 && start.y - game.hero.y < 120; i++) game.frame();
    game.up("ArrowUp");
    game.play(2000);
    expect(game.status).toBe(said("down and right"));
  });

  it("does not repeat through pause and resume", async () => {
    const game = await announced();
    const count = game.writes.length;
    game.press("p");
    game.play(5000);
    expect(game.drawn).toContain("PAUSED");
    game.press("p");
    game.play(3000);
    expect(game.writes).toHaveLength(count);
    expect(game.status).toBe(said("right"));
  });

  it("clears when the game rescues the last kitten, and stays clear", async () => {
    const game = await announced();
    game.rescue();
    expect(game.status).toBe("");
    expect(game.arrows).toEqual([]);
    const count = game.announced.length;
    game.play(6000);
    expect(game.status).toBe("");
    expect(game.announced).toHaveLength(count);
  });

  it("drops a pending direction when the last kitten is rescued", async () => {
    const game = await announced();
    game.aim(90);
    game.play(500);
    game.rescue();
    game.play(3000);
    expect(game.status).toBe("");
    expect(game.announced).toHaveLength(1);
  });

  it("clears on return to the title screen", async () => {
    const game = await announced();
    game.press("p");
    game.press("t");
    game.press("Enter");
    expect(game.drawn).toContain("How many players?");
    expect(game.status).toBe("");
  });
});
