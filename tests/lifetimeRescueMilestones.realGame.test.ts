// "N kittens are home!" header announcements, played through the real game with keys.
// The only thing altered is the size of Luna's moonlight rescue: a level has too
// few kittens to cross a hundred in one go, so a test can ask for a larger batch.
import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "goodcat.homeSafe";
const HERO_KEY = "goodcat.lastHero.player1";
const MILESTONE = /kittens are home!/;
const msg = (n: number) => `${n} kittens are home!`;
/** Stickers already earned, so that they do not take a turn in the header. */
const QUIET = { "goodcat.sticker.01": "yes", "goodcat.sticker.02": "yes" };
const FRAME = 16;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock("../src/gameplay");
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

/** `batchTo` makes the first moonlight rescue bring the stored total to that number. */
async function boot(initial: Record<string, string>, batchTo?: number) {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let seed = 7;
  vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);

  const data = new Map(Object.entries(initial));
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };

  let batched = false;
  vi.doMock("../src/gameplay", async () => {
    const real = await vi.importActual<typeof import("../src/gameplay")>("../src/gameplay");
    return {
      ...real,
      rescueKittensInRadius: (...args: Parameters<typeof real.rescueKittensInRadius>) => {
        const [origin, kittens] = args;
        if (batchTo === undefined || batched) return real.rescueKittensInRadius(...args);
        batched = true;
        const rescued = real.rescueKittensInRadius(origin, kittens, Infinity);
        const wanted = batchTo - Number(data.get(KEY) ?? 0);
        const like = kittens[0];
        while (rescued.length < wanted) rescued.push({ ...like, saved: true });
        return rescued;
      },
    };
  });

  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let drawn: string[] = [];
  let points: { x: number; y: number }[] = [];
  const context = anything({
    fillText: (text: string) => { drawn.push(String(text)); },
    translate: (x: number, y: number) => { points.push({ x, y }); },
  });
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", style: anything(),
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const elements = new Map<string, any>();
  const canvas = element({ width: 960, height: 640, getContext: () => context });
  const byId = (id: string) => {
    if (id === "game") return canvas;
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", {
    getElementById: byId,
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
  let nextFrame: ((time: number) => void) | null = null;
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });
  await import("../src/main");

  /** Every change of the header line, with when it happened. */
  const shown: { text: string; from: number }[] = [];
  function tick() {
    drawn = [];
    points = [];
    vi.advanceTimersByTime(FRAME);
    const run = nextFrame!;
    nextFrame = null;
    run((time += FRAME));
    const text = String(byId("title").textContent);
    if (shown.at(-1)?.text !== text) shown.push({ text, from: time });
  }
  const event = (key: string) => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  const down = (key: string) => listeners.keydown.forEach((fn) => fn(event(key)));
  const up = (key: string) => listeners.keyup.forEach((fn) => fn(event(key)));
  function press(key: string) { down(key); tick(); up(key); tick(); }
  tick();

  const total = () => Number(data.get(KEY) ?? 0);

  /** Walks the first hero round the city until `done`, then lets go of the keys. */
  function walkUntil(done: () => boolean, players = 1) {
    let hero = { x: 480, y: 320 };
    const held = new Set<string>();
    const steer = (keys: string[]) => {
      for (const k of [...held]) if (!keys.includes(k)) { up(k); held.delete(k); }
      for (const k of keys) if (!held.has(k)) { down(k); held.add(k); }
    };
    const route = [[40, 40], [920, 40], [920, 140], [40, 140], [40, 240], [920, 240], [920, 340], [40, 340], [40, 440], [920, 440], [920, 540], [40, 540], [40, 600], [920, 600]];
    let stop = 0;
    for (let frame = 0; frame < 30_000 && !done(); frame++) {
      tick();
      // A hero is drawn at its position and then moved only by its little bob.
      // With two players, the first is drawn before the second.
      const heroes = points.filter((p, i) => points[i + 1]?.x === 0 && Math.abs(points[i + 1].y) <= 2 && p.x > 0);
      const mine = heroes.at(-players);
      if (mine) hero = mine;
      if (Math.hypot(route[stop][0] - hero.x, route[stop][1] - hero.y) < 24) stop = (stop + 1) % route.length;
      const [x, y] = route[stop];
      const keys: string[] = [];
      if (x - hero.x > 6) keys.push("ArrowRight");
      if (hero.x - x > 6) keys.push("ArrowLeft");
      if (y - hero.y > 6) keys.push("ArrowDown");
      if (hero.y - y > 6) keys.push("ArrowUp");
      steer(keys);
    }
    steer([]);
    expect(done(), "the walk reached its goal").toBe(true);
  }

  return {
    press, tick, walkUntil, total, shown,
    stored: (): Record<string, string> => Object.fromEntries(data),
    score: () => String(byId("score").textContent),
    draws: (text: string) => drawn.includes(text),
    title: () => String(byId("title").textContent),
    start() { press("1"); press("Enter"); press("Enter"); },
    idle(ms: number) { for (let i = 0; i < ms / FRAME; i++) tick(); },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

/** Each milestone appearance and how long it stayed. */
function announcements(game: Game) {
  return game.shown.flatMap((m, i) => MILESTONE.test(m.text)
    ? [{ text: m.text, from: m.from, ms: (game.shown[i + 1]?.from ?? Infinity) - m.from }]
    : []);
}
const texts = (game: Game) => announcements(game).map((a) => a.text);
function expectAboutFourSeconds(ms: number) {
  expect(Math.abs(ms - 4000), `shown for ${ms}ms`).toBeLessThanOrEqual(2 * FRAME);
}

/** Starts a game with `stored` kittens home, rescues at least one, and waits. */
async function rescueFrom(stored: number, extra: Record<string, string> = QUIET) {
  const game = await boot({ ...extra, [KEY]: String(stored) });
  game.start();
  game.walkUntil(() => game.total() > stored);
  const rescuedTotal = game.total();
  const score = game.score();
  game.idle(10_000);
  return { game, rescuedTotal, score };
}

/** Plays Luna until the moonlight rescue has taken the total to `to`. */
async function batch(from: number, to: number) {
  const game = await boot({ ...QUIET, [HERO_KEY]: "luna", [KEY]: String(from) }, to);
  game.start();
  game.walkUntil(() => game.total() >= to);
  expect(game.total()).toBe(to);
  game.idle(20_000);
  return game;
}

describe("a single rescue", () => {
  it("announces 100 once, for about four seconds, starting from 99", async () => {
    const { game, rescuedTotal } = await rescueFrom(99);

    expect(rescuedTotal).toBe(100);
    expect(game.stored()[KEY]).toBe("100");
    expect(texts(game)).toEqual([msg(100)]);
    expectAboutFourSeconds(announcements(game)[0].ms);
  });

  it("numbers a later hundred correctly", async () => {
    const { game } = await rescueFrom(1299);
    expect(texts(game)).toEqual([msg(1300)]);
  });

  it.each([0, 42, 100])("says nothing when the rescue from %i crosses no hundred", async (stored) => {
    const { game, rescuedTotal } = await rescueFrom(stored);

    expect(rescuedTotal).toBe(stored + 1);
    expect(texts(game)).toEqual([]);
  });
});

describe("a batch rescue", () => {
  it("announces every crossed hundred once, in order, about four seconds each", async () => {
    const game = await batch(150, 410);

    expect(texts(game)).toEqual([msg(200), msg(300), msg(400)]);
    for (const a of announcements(game)) expectAboutFourSeconds(a.ms);
  });

  it("counts the hundred it lands on, not the one it started from", async () => {
    const game = await batch(100, 300);
    expect(texts(game)).toEqual([msg(200), msg(300)]);
  });

  it("says nothing when it stops short of the next hundred", async () => {
    const game = await batch(150, 199);
    expect(texts(game)).toEqual([]);
  });
});

describe("taking turns in the header", () => {
  it("waits for stickers already there", async () => {
    // Two heroes with the other three already played earn two stickers at the start.
    const game = await boot({
      "goodcat.sticker.01": "yes",
      "goodcat.heroesPlayed": JSON.stringify(["buddy", "bitsy", "luna"]),
      [KEY]: "99",
    });
    for (const key of ["2", "Enter", "Enter", "Enter"]) game.press(key);
    game.walkUntil(() => game.total() >= 100, 2);
    expect(game.title(), "the rescue happens while a sticker is showing").toContain("New sticker");
    game.idle(16_000);

    const lines = game.shown.map((m) => m.text);
    const at = lines.indexOf(msg(100));
    expect(lines.slice(at - 2, at)).toEqual(["New sticker: Teamwork Star", "New sticker: Hero Buddy"]);
    expect(texts(game)).toEqual([msg(100)]);
    const [first, second, milestone] = game.shown.slice(at - 2);
    expect(Math.abs(second.from - first.from - 4000)).toBeLessThanOrEqual(2 * FRAME);
    expect(Math.abs(milestone.from - second.from - 4000)).toBeLessThanOrEqual(2 * FRAME);
    expectAboutFourSeconds(announcements(game)[0].ms);
  });

  it("returns for the rest of its time after a setting answers, without a second copy", async () => {
    const game = await boot({ ...QUIET, [KEY]: "99" });
    game.start();
    game.walkUntil(() => game.title() === msg(100));
    game.idle(1000);
    game.press("v");
    game.idle(12_000);

    const parts = announcements(game);
    expect(parts.map((p) => p.text)).toEqual([msg(100), msg(100)]);
    const at = game.shown.findIndex((m) => m.text === msg(100));
    expect(game.shown.slice(at, at + 3).map((m) => m.text)).toEqual([msg(100), "High Contrast On", msg(100)]);
    expectAboutFourSeconds(parts[0].ms + parts[1].ms);
  });
});

describe("what stays the same", () => {
  it("awards the same points whether or not the rescue crosses a hundred", async () => {
    const crossing = await rescueFrom(99);
    const plain = await rescueFrom(5);

    expect(crossing.score).not.toBe("0");
    expect(crossing.score).toBe(plain.score);
  });

  it("keeps the stored total and the title-screen line as they were", async () => {
    const { game } = await rescueFrom(99);
    const reloaded = await boot(game.stored());
    reloaded.tick();

    expect(reloaded.stored()[KEY]).toBe("100");
    expect(reloaded.draws("Kittens home safe: 100")).toBe(true);
    expect(texts(reloaded), "loading a stored hundred announces nothing").toEqual([]);
  });
});
