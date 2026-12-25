// The break reminder in the real game. Boots src/main.ts on stub page objects and
// plays it with keys and animation frames. Active-level time is counted here from
// what is on screen, one frame at a time, so the test knows nothing about how the
// game counts it.
import { afterEach, describe, expect, it, vi } from "vitest";

const REMINDER = "Time for a paw stretch?";
const NORMAL = "Super Kitties 🦸‍♀️";
const INTERVAL = 30 * 60_000;
const SHOWN_FOR = 5_000;
/** How close to a boundary the header is looked at, on both sides. */
const MARGIN = 500;
const FRAME = 50;
/** Long frames cover the half hours. */
const LONG_FRAME = 1_000;
/** A key that does nothing, often enough that the inactivity auto-pause stays away. */
const KEEP_AWAKE = 60_000;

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
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  let seed = 7;
  vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);

  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const listen = (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); };
  let drawn: string[] = [];
  let points: { x: number; y: number }[] = [];
  const context = anything({
    fillText: (text: string) => { drawn.push(String(text)); },
    translate: (x: number, y: number) => { points.push({ x, y }); },
  });
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", style: { color: "", fontSize: "", setProperty() {} },
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const elements = new Map<string, any>();
  const canvas = element({ width: 960, height: 640, getContext: () => context });
  const byId = (id: string) => {
    if (id === "game") return canvas;
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
  const page = { title: "Super Kitties", getElementById: byId, documentElement: element(), createElement: () => element(), addEventListener: listen };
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
  vi.stubGlobal("Audio", function () { return anything({ paused: true, play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: ((time: number) => void) | null = null;
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });
  await import("../src/main");

  const draws = (text: string) => drawn.some((d) => d.includes(text));
  const text = (id: string): string => String(byId(id).textContent);
  const title = () => text("title");
  const pauseScreen = () => drawn.includes("PAUSED") && draws("P: resume");
  const onTitle = () => draws("How many players?");
  const intermission = () => draws("cleared!");
  const scoreScreen = () => draws("Final score:");
  const playing = () => text("small-title").endsWith("· P pause") && !pauseScreen() && !intermission() && !scoreScreen();

  /** Milliseconds of active level play so far on this page. */
  let active = 0;
  /** The active time at which each reminder came up, and at which it went away. */
  const appeared: number[] = [];
  const disappeared: number[] = [];
  let reminding = false;

  function step(ms: number) {
    drawn = [];
    points = [];
    time += ms;
    vi.advanceTimersByTime(ms);
    const run = nextFrame!;
    nextFrame = null;
    run(time);
    if (playing()) active += ms;
    if ((title() === REMINDER) !== reminding) {
      reminding = !reminding;
      (reminding ? appeared : disappeared).push(active);
    }
  }
  /** Lets `ms` of wall time pass without a key. */
  function wait(ms: number, frame = FRAME) {
    for (let left = ms; left > 0; left -= frame) step(Math.min(frame, left));
  }
  const send = (type: "keydown" | "keyup", key: string) =>
    listeners[type]?.forEach((fn) => fn({ type, key, repeat: false, timeStamp: time, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} }));
  const down = (key: string) => send("keydown", key);
  const up = (key: string) => send("keyup", key);
  function press(key: string) { down(key); up(key); step(FRAME); }

  /** Plays on until the page has `target` ms of active level time. */
  function playUntil(target: number) {
    let sincePress = KEEP_AWAKE;
    while (active < target) {
      if (sincePress >= KEEP_AWAKE) { press("q"); sincePress = 0; expect(playing(), "the level is running").toBe(true); continue; }
      const left = target - active;
      const ms = !reminding && left > 10_000 ? LONG_FRAME : Math.min(FRAME, left);
      const before = active;
      step(ms);
      expect(active, `the level is still running at ${before} ms`).toBe(before + ms);
      sincePress += ms;
    }
  }

  step(FRAME);

  /** A hero is drawn at its position and then moved only by its little bob. */
  const heroAt = () => points[points.findLastIndex((p, i) => points[i + 1]?.x === 0 && Math.abs(points[i + 1].y) <= 2 && p.x > 0)];

  /** From the title to a one-player level. */
  function start() {
    press("1"); press("Enter"); press("Enter");
    expect(playing(), "a level is being played").toBe(true);
  }

  /** The boss is the thing with three stars in a row above it. */
  function bossAt() {
    for (let i = 0; i + 2 < points.length; i++) {
      const [a, b, c] = points.slice(i, i + 3);
      if (a.y === b.y && b.y === c.y && b.x - a.x === 18 && c.x - b.x === 18) return { x: b.x, y: b.y + 50 };
    }
    return null;
  }

  /** Walks into orbs for the kittens and runs down the boss until the intermission. */
  function clearLevel() {
    let hero = { x: 480, y: 320 };
    const held = new Set<string>();
    const steer = (keys: string[]) => {
      for (const k of [...held]) if (!keys.includes(k)) { up(k); held.delete(k); }
      for (const k of keys) if (!held.has(k)) { down(k); held.add(k); }
    };
    const route = [[40, 40], [920, 40], [920, 140], [40, 140], [40, 240], [920, 240], [920, 340], [40, 340], [40, 440], [920, 440], [920, 540], [40, 540], [40, 600], [920, 600]];
    let stop = 0;
    for (let frame = 0; frame < 150_000 && !intermission(); frame++) {
      step(16);
      hero = heroAt() ?? hero;
      const boss = frame % 1200 < 600 ? bossAt() : null;
      if (!boss && Math.hypot(route[stop][0] - hero.x, route[stop][1] - hero.y) < 24) stop = (stop + 1) % route.length;
      const target = boss ?? { x: route[stop][0], y: route[stop][1] };
      const keys: string[] = [];
      if (target.x - hero.x > 6) keys.push("ArrowRight");
      if (hero.x - target.x > 6) keys.push("ArrowLeft");
      if (target.y - hero.y > 6) keys.push("ArrowDown");
      if (hero.y - target.y > 6) keys.push("ArrowUp");
      steer(keys);
    }
    steer([]);
    expect(intermission(), "the level was cleared").toBe(true);
  }

  return {
    wait, press, down, up, start, playUntil, clearLevel, title, text, pauseScreen, playing, onTitle, intermission, heroAt,
    appeared, disappeared,
    active: () => active,
    style: () => ({ ...byId("title").style, setProperty: undefined }),
    /** Everything in the header besides the message itself. */
    header: () => ({
      score: text("score"),
      counts: text("kitten-counts"),
      countsHidden: byId("kitten-counts").hidden,
      sound: text("sound-indicator"),
      status: text("small-status"),
      document: page.title,
    }),
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

function expectDue(game: Game, threshold: number) {
  game.playUntil(threshold - MARGIN);
  expect(game.title(), `no reminder just before ${threshold} ms`).toBe(NORMAL);
  game.playUntil(threshold + MARGIN);
  expect(game.title(), `reminder just after ${threshold} ms`).toBe(REMINDER);
}

/** One reminder for each threshold reached, each up for five active seconds. */
function expectReminders(game: Game, count: number) {
  expect(game.appeared).toHaveLength(count);
  expect(game.disappeared).toHaveLength(count);
  game.appeared.forEach((at, i) => {
    expect(Math.abs(at - (i + 1) * INTERVAL), `reminder ${i + 1} came up at ${at} ms`).toBeLessThanOrEqual(MARGIN);
    expect(Math.abs(game.disappeared[i] - at - SHOWN_FOR), `reminder ${i + 1} stayed until ${game.disappeared[i]} ms`).toBeLessThanOrEqual(2 * FRAME);
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the break reminder in the real game", () => {
  it("comes up after 30 active minutes for five seconds, and again each 30 after", async () => {
    const game = await boot();
    game.start();
    game.playUntil(INTERVAL - MARGIN);
    expect(game.title()).toBe(NORMAL);
    const header = game.header();
    const style = game.style();
    game.playUntil(INTERVAL + MARGIN);
    expect(game.title()).toBe(REMINDER);
    expect(game.text("small-title"), "the narrow header carries it too").toBe(`${REMINDER} · P pause`);
    expect(game.playing()).toBe(true);
    expect(game.header()).toEqual(header);

    // The hero still moves while the reminder is up.
    const x = game.heroAt().x;
    game.down("ArrowRight");
    game.wait(500);
    game.up("ArrowRight");
    expect(game.heroAt().x).toBeGreaterThan(x);
    expect(game.playing()).toBe(true);

    game.playUntil(INTERVAL + SHOWN_FOR - MARGIN);
    expect(game.title()).toBe(REMINDER);
    game.playUntil(INTERVAL + SHOWN_FOR + MARGIN);
    expect(game.title()).toBe(NORMAL);
    expect(game.text("small-title")).toBe(`${NORMAL} · P pause`);
    expect(game.style()).toEqual(style);
    expect(game.playing()).toBe(true);

    expectDue(game, 2 * INTERVAL);
    expectDue(game, 3 * INTERVAL);
    game.playUntil(3 * INTERVAL + 2 * SHOWN_FOR);
    expectReminders(game, 3);
  });

  it("does not count the title, hero selection, pauses or the automatic pause", async () => {
    const game = await boot();
    const away = INTERVAL + 60_000;
    game.wait(away, LONG_FRAME);
    expect(game.onTitle()).toBe(true);
    game.press("1");
    game.press("Enter");
    game.wait(away, LONG_FRAME);
    expect(game.active()).toBe(0);
    game.press("Enter");
    game.playUntil(10 * 60_000);

    game.press("p");
    game.wait(away, LONG_FRAME);
    expect(game.pauseScreen()).toBe(true);
    game.press("p");
    game.playUntil(20 * 60_000);

    // No key at all: the game pauses itself after two minutes.
    game.wait(away, LONG_FRAME);
    expect(game.pauseScreen()).toBe(true);
    game.press("p");

    expect(game.appeared).toEqual([]);
    expectDue(game, INTERVAL);
    game.playUntil(INTERVAL + 2 * SHOWN_FOR);
    expectReminders(game, 1);
  });

  it("keeps the rest of its five seconds through a pause", async () => {
    const game = await boot();
    game.start();
    expectDue(game, INTERVAL);
    game.playUntil(INTERVAL + 2_000);
    game.press("p");
    game.wait(60_000, LONG_FRAME);
    expect(game.pauseScreen()).toBe(true);
    game.press("p");
    game.playUntil(INTERVAL + SHOWN_FOR - MARGIN);
    expect(game.title()).toBe(REMINDER);
    game.playUntil(INTERVAL + SHOWN_FOR + MARGIN);
    expect(game.title()).toBe(NORMAL);
  });

  it("restores the normal header when leaving a level during the reminder", async () => {
    const game = await boot();
    game.start();
    expectDue(game, INTERVAL);
    game.press("p"); game.press("t"); game.press("Enter");
    expect(game.onTitle()).toBe(true);
    expect(game.title()).toBe(NORMAL);
    game.wait(INTERVAL + SHOWN_FOR, LONG_FRAME);
    expect(game.onTitle()).toBe(true);
    expect(game.title()).toBe(NORMAL);
    expect(game.appeared).toHaveLength(1);
  });

  it("holds queued header messages until the reminder has finished", async () => {
    const game = await boot();
    game.start();
    expectDue(game, INTERVAL);
    game.press("p");
    game.press("n");
    expect(game.title()).toBe(REMINDER);

    game.press("p");
    game.playUntil(INTERVAL + SHOWN_FOR + MARGIN);
    expect(game.title()).toBe("Picture saved to this device");
    game.wait(3_100);
    expect(game.title()).toBe(NORMAL);
  });

  it("adds up play across games on the same page, by way of the title and by restarting", async () => {
    const game = await boot();
    game.start();
    game.playUntil(12 * 60_000);

    game.press("p"); game.press("t"); game.press("Enter");
    expect(game.onTitle()).toBe(true);
    game.wait(INTERVAL, LONG_FRAME);
    game.start();
    game.playUntil(24 * 60_000);

    game.press("p"); game.press("r"); game.press("Enter");
    game.wait(5_000);
    if (game.pauseScreen()) {
      game.wait(INTERVAL, LONG_FRAME);
      game.press("p");
    }
    expect(game.playing()).toBe(true);
    expectDue(game, INTERVAL);

    game.playUntil(INTERVAL + 2 * SHOWN_FOR);
    game.press("p"); game.press("t"); game.press("Enter");
    game.start();
    expectDue(game, 2 * INTERVAL);
    game.playUntil(2 * INTERVAL + 2 * SHOWN_FOR);
    expectReminders(game, 2);
  });

  it("does not count an intermission", async () => {
    const game = await boot();
    game.start();
    game.clearLevel();
    expect(game.active(), "the level was cleared well inside the first half hour").toBeLessThan(INTERVAL - 60_000);

    // The intermission is longer than the margin, so counting any of it would
    // bring the reminder up too early.
    game.wait(2_400);
    expect(game.intermission()).toBe(true);
    game.wait(200);
    expect(game.playing(), "the next level started").toBe(true);

    expectDue(game, INTERVAL);
  });
});
