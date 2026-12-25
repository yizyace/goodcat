// Drives the real src/main.ts through its window key handlers and animation
// frames, and records every write to the visible header (#title). The harness
// holds the game's own hero and kitten objects so that the game's own rescue and
// boss-contact rules fire at a chosen moment.
import { afterEach, describe, expect, it, vi } from "vitest";

const push = Array.prototype.push;

afterEach(() => {
  Array.prototype.push = push;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Point = { x: number; y: number };
type Kitten = Point & { vx: number; vy: number; wanderTimer: number; saved: boolean };
type Listener = (event: unknown) => void;

const STEP = 100;
const CUE_MS = 3000;
const DAY_CUE = "Now catch Mr. Puppypaws!";
const NIGHT_CUE = "Now catch the Cat Burglar!";
const STICKER = "New sticker: Rescue Star";
const TITLE = "Super Kitties 🦸‍♀️";
const LAST_KITTEN_POINTS = 3920;
const LIFETIME_RESCUES_KEY = "goodcat.homeSafe";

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

async function boot(lifetimeRescues = 0, stickerEarned = false) {
  vi.resetModules();
  // The intermission ends on a timeout; keep it in step with the frame clock.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  let seed = 11;
  vi.spyOn(Math, "random").mockImplementation(() => (seed = (seed * 48271) % 2147483647) / 2147483647);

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

  /** Every change the game makes to the header, with its time. */
  const header: { at: number; text: string }[] = [];
  let headerText = TITLE;
  let drawn: string[] = [];
  let points: Point[] = [];
  const ctx = anything({
    fillText: (text: string) => { drawn.push(String(text)); },
    measureText: () => ({ width: 10 }),
    translate: (x: number, y: number) => { points.push({ x, y }); },
  });
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const title = element();
  const titleProxy = new Proxy(title, {
    get: (target, key) => (key === "textContent" ? headerText : target[key]),
    set: (target, key, value) => {
      if (key === "textContent") { headerText = String(value); header.push({ at: time, text: headerText }); }
      else target[key] = value;
      return true;
    },
  });
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const elements = new Map<string, any>([["game", canvas], ["title", titleProxy]]);
  const byId = (id: string) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const listeners: Record<string, Listener[]> = {};
  const add = (type: string, fn: Listener) => { (listeners[type] ??= []).push(fn); };
  const data = new Map<string, string>([
    [LIFETIME_RESCUES_KEY, String(lifetimeRescues)],
    ...(stickerEarned ? [["goodcat.sticker.01", "yes"] as [string, string]] : []),
  ]);
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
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

  /** Run before each frame, to hold heroes and kittens where the test wants them. */
  let arrange = () => {};

  function frame() {
    orbs.length = 0; // no power-ups: nothing but contact rescues or hits
    arrange(); // reads where the last frame drew the boss
    drawn = [];
    points = [];
    vi.advanceTimersByTime(STEP);
    nextFrame((time += STEP));
  }
  function play(ms: number) {
    for (const end = time + ms; time < end;) frame();
  }
  const event = (key: string) => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  function press(key: string) {
    (listeners.keydown ?? []).forEach((fn) => fn(event(key)));
    frame();
    (listeners.keyup ?? []).forEach((fn) => fn(event(key)));
    frame();
  }

  /** The boss is the thing with three stars in a row above it. */
  function bossAt(): Point | null {
    for (let i = 0; i + 2 < points.length; i++) {
      const [a, b, c] = points.slice(i, i + 3);
      if (a.y === b.y && b.y === c.y && b.x - a.x === 18 && c.x - b.x === 18) return { x: b.x, y: b.y + 50 };
    }
    return null;
  }

  const hold = (kitten: Kitten, at: Point) => Object.assign(kitten, at, { vx: 0, vy: 0, wanderTimer: 1e9 });
  /** A spot well out of the hero's reach. */
  const away = () => ({ x: heroes[0].x < 480 ? 900 : 60, y: heroes[0].y < 320 ? 580 : 60 });
  const unsaved = () => kittens.filter((k) => !k.saved);

  /** Holds every unsaved kitten out of reach. */
  function keepApart() {
    arrange = () => { for (const k of unsaved()) hold(k, away()); };
  }

  frame();
  press("1");
  press("Enter");
  press("Enter");
  expect(heroes).toHaveLength(1);
  expect(kittens).toHaveLength(6);
  keepApart();
  frame();

  return {
    frame, play, header,
    press,
    get time() { return time; },
    get title() { return headerText; },
    get kittens() { return kittens; },
    get score() { return String(byId("score").textContent); },
    get counts() { return String(byId("kitten-counts").textContent); },
    shows: (text: string) => drawn.some((d) => d.includes(text)),
    /** Saves all but one kitten without the game's rescue, so only the last one scores. */
    leaveOne() {
      for (const kitten of unsaved().slice(1)) kitten.saved = true;
    },
    /** Brings one kitten to the hero, so the game's own rescue catches it. */
    rescueOne() {
      const next = unsaved()[0];
      arrange = () => {
        for (const k of unsaved()) hold(k, k === next ? heroes[0] : away());
      };
      frame();
      expect(next.saved).toBe(true);
      keepApart();
    },
    /** Keeps the hero on the boss until the game's own contact rule catches it. */
    catchBoss() {
      let boss = bossAt();
      expect(boss, "the boss is on screen").not.toBeNull();
      arrange = () => {
        boss = bossAt() ?? boss;
        Object.assign(heroes[0], boss);
        for (const k of unsaved()) hold(k, away());
      };
      // Three hits, five seconds of invulnerability after each of the first two.
      // Only the catching hit scores, so a new score means the boss is caught.
      const before = String(byId("score").textContent);
      for (let i = 0; i < 200 && String(byId("score").textContent) === before; i++) frame();
      expect(String(byId("score").textContent), "the boss was caught").not.toBe(before);
      keepApart();
    },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

const reminders = (game: Game) => game.header.filter((write) => write.text.startsWith("Now catch"));

/** The header's next change after the given write. */
const after = (game: Game, write: { at: number }) => game.header.find((next) => next.at > write.at);

/** One kitten left, with the first-kitten sticker already come and gone. */
async function beforeLastKitten(): Promise<Game> {
  const game = await boot();
  game.rescueOne();
  game.play(5000);
  expect(game.title).toBe(TITLE);
  game.leaveOne();
  return game;
}

function expectOneCue(game: Game, text: string, from: number) {
  const shown = reminders(game).filter((write) => write.at >= from);
  expect(shown.map((write) => write.text)).toEqual([text]);
  // Nothing else was in the header, so the cue answers the rescue itself.
  expect(shown[0].at - from).toBeLessThanOrEqual(STEP);
  const end = after(game, shown[0]);
  expect(end?.text).toBe(TITLE);
  expect(end!.at - shown[0].at).toBeGreaterThanOrEqual(CUE_MS);
  expect(end!.at - shown[0].at).toBeLessThanOrEqual(CUE_MS + STEP);
}

/** Catches the boss after the last kitten, and waits out the intermission. */
function finishDay(game: Game) {
  game.catchBoss();
  expect(game.shows("Level 1 cleared!")).toBe(true);
  game.play(8000);
  expect(game.kittens.filter((k) => !k.saved)).toHaveLength(6);
}

describe("boss reminder after the last kitten, in the real game", () => {
  it("shows the day cue once, for about three seconds, and only the night cue the next level", async () => {
    const game = await beforeLastKitten();
    expect(reminders(game)).toEqual([]);
    const dayRescue = game.time;
    game.rescueOne();
    game.play(10_000);
    expectOneCue(game, DAY_CUE, dayRescue);

    finishDay(game);
    expect(reminders(game)).toHaveLength(1);
    game.leaveOne();
    const nightRescue = game.time;
    game.rescueOne();
    game.play(10_000);
    expectOneCue(game, NIGHT_CUE, nightRescue);
    expect(reminders(game)).toHaveLength(2);
  });

  it("follows a message that is already showing, with no gap", async () => {
    const game = await boot();
    game.rescueOne();
    const sticker = game.header.find((write) => write.text === STICKER)!;
    expect(sticker).toBeDefined();
    game.play(1000);
    expect(game.title).toBe(STICKER);
    game.leaveOne();
    game.rescueOne();
    expect(game.title).toBe(STICKER);
    game.play(10_000);

    const next = after(game, sticker)!;
    expect(next.text).toBe(DAY_CUE);
    expect(next.at - sticker.at).toBeGreaterThanOrEqual(4000);
    expect(next.at - sticker.at).toBeLessThanOrEqual(4000 + STEP);
    expect(reminders(game)).toEqual([next]);
    const end = after(game, next)!;
    expect(end.text).toBe(TITLE);
    expect(end.at - next.at).toBeGreaterThanOrEqual(CUE_MS);
    expect(end.at - next.at).toBeLessThanOrEqual(CUE_MS + STEP);
  });

  it("puts the cue ahead of the lifetime milestone queued by that same final rescue", async () => {
    const game = await boot(98, true);
    game.rescueOne();
    game.play(5000);
    expect(game.title).toBe(TITLE);
    game.leaveOne();
    const finalRescue = game.time;
    game.rescueOne();
    game.play(10_000);

    const cue = reminders(game).find((write) => write.at >= finalRescue)!;
    const milestone = game.header.find((write) => write.text === "100 kittens are home!")!;
    expect(cue).toBeDefined();
    expect(milestone).toBeDefined();
    expect(cue.at).toBeLessThan(milestone.at);
    expect(cue.at - finalRescue).toBeLessThanOrEqual(STEP);
    expect(reminders(game).filter((write) => write.at >= finalRescue)).toEqual([cue]);
    const cueEnd = after(game, cue)!;
    expect(cueEnd.text).toBe("100 kittens are home!");
    expect(cueEnd.at - cue.at).toBeGreaterThanOrEqual(CUE_MS);
    expect(cueEnd.at - cue.at).toBeLessThanOrEqual(CUE_MS + STEP);
  });

  it("shows no cue in either level when the boss is caught first", async () => {
    const game = await beforeLastKitten();
    game.catchBoss();
    game.play(1000);
    game.rescueOne();
    expect(game.shows("Level 1 cleared!")).toBe(true);
    game.play(8000);
    expect(game.kittens.filter((k) => !k.saved)).toHaveLength(6);

    game.leaveOne();
    game.catchBoss();
    game.play(1000);
    game.rescueOne();
    expect(game.shows("Level 2 cleared!")).toBe(true);
    game.play(8000);
    expect(reminders(game)).toEqual([]);
  });

  it("leaves the rescue count, the points and the level ending as they were", async () => {
    const game = await beforeLastKitten();
    const before = Number(game.score.replaceAll(",", ""));
    game.rescueOne();
    const scored = game.score;
    // Measured on the game before this feature, with the same clock and actions.
    expect(Number(scored.replaceAll(",", "")) - before).toBe(LAST_KITTEN_POINTS);
    expect(game.counts).toMatch(/^Rescued: 6 · Remaining: 0 /);

    // The level stays open for as long as the boss is free.
    game.play(8000);
    expect(game.score).toBe(scored);
    expect(game.counts).toMatch(/^Rescued: 6 · Remaining: 0 /);
    expect(game.shows("cleared!")).toBe(false);
    expect(game.shows("Level 1 of")).toBe(true);

    finishDay(game);
    expect(game.shows("Level 2 of")).toBe(true);
  });

  it("drops a queued reminder when restarting or returning to the title", async () => {
    for (const destination of ["restart", "title"] as const) {
      const game = await boot();
      game.rescueOne(); // sticker remains ahead of the reminder
      game.leaveOne();
      game.rescueOne();
      expect(reminders(game)).toEqual([]);
      game.press("p");
      game.press(destination === "restart" ? "r" : "t");
      game.press("enter");
      game.play(10_000);
      expect(reminders(game), destination).toEqual([]);
      if (destination === "restart") expect(game.counts).toBe("Rescued: 0 · Remaining: 6");
      else expect(game.title).toBe(TITLE);
    }
  });

  it("drops the queued reminder when the boss is caught before its turn", async () => {
    const game = await boot();
    game.rescueOne(); // leave the sticker active
    game.leaveOne();
    game.rescueOne(); // queues reminder behind the sticker
    expect(reminders(game)).toEqual([]);
    game.catchBoss();
    expect(game.title).not.toBe(DAY_CUE);
    const caughtAt = game.time;
    game.play(10_000);
    expect(reminders(game).filter((write) => write.at >= caughtAt)).toEqual([]);
  });
});
