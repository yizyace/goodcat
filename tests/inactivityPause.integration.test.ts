// Boots the real game on stub page objects and leaves the keyboard alone. One fake
// clock drives the frames, performance.now, Date and timers, so the test does not
// depend on which of them the game uses to measure inactivity.
import { afterEach, describe, expect, it, vi } from "vitest";

const LIMIT = 120_000;
/** How close to the limit the game is looked at, on both sides. */
const MARGIN = 100;
const FRAME = 50;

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
    hidden: false, textContent: "", style: anything(),
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const elements = new Map<string, any>();
  const canvas = element({ width: 960, height: 640, getContext: () => context });
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  const page = {
    title: "Super Kitties",
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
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
  vi.stubGlobal("Audio", function () { return anything({ paused: true, play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: ((time: number) => void) | null = null;
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });
  await import("../src/main");

  function step(ms: number) {
    drawn = [];
    points = [];
    time += ms;
    vi.advanceTimersByTime(ms);
    const run = nextFrame!;
    nextFrame = null;
    run(time);
  }
  /** Lets `ms` of wall time pass, frame by frame. */
  function wait(ms: number) {
    for (let left = ms; left > 0; left -= FRAME) step(Math.min(FRAME, left));
  }
  const send = (type: "keydown" | "keyup", key: string, repeat = false) =>
    listeners[type]?.forEach((fn) => fn({ type, key, repeat, timeStamp: time, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} }));
  const down = (key: string, repeat = false) => send("keydown", key, repeat);
  const up = (key: string) => send("keyup", key);
  /** A key tapped and released at the current instant, followed by one frame. */
  function press(key: string) { down(key); up(key); step(FRAME); }

  const draws = (text: string) => drawn.some((d) => d.includes(text));
  const pauseScreen = () => drawn.includes("PAUSED") && draws("P: resume");
  const hint = () => String(elements.get("small-title").textContent);
  const playing = () => !pauseScreen() && hint().endsWith("· P pause");
  const onTitle = () => draws("How many players?");
  /** A hero is drawn at its position and then moved only by its little bob. */
  const heroX = () => points[points.findLastIndex((p, i) => points[i + 1]?.x === 0 && Math.abs(points[i + 1].y) <= 2 && p.x > 0)].x;

  step(FRAME);

  return {
    wait, press, down, hint, pauseScreen, playing, onTitle, heroX,
    title: () => page.title,
    start() {
      press("1"); press("Enter"); press("Enter");
      expect(playing(), "a level is being played").toBe(true);
    },
    /** With the interval starting now: still playing just before the limit, paused just after. */
    expectPauseAfterLimit(elapsed = 0) {
      wait(LIMIT - MARGIN - elapsed);
      expect(playing(), "still playing just before two minutes").toBe(true);
      wait(2 * MARGIN);
      expect(pauseScreen(), "paused just after two minutes").toBe(true);
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("inactivity auto-pause in the real game", () => {
  it("shows the normal pause screen after two minutes without a key, and stays there", async () => {
    const game = await boot();
    game.start();
    game.expectPauseAfterLimit();
    expect(game.title()).toBe("Paused — Super Kitties");
    game.wait(LIMIT);
    expect(game.pauseScreen()).toBe(true);
    game.press("p");
    expect(game.playing(), "one P resumes").toBe(true);
  });

  it("also pauses a two-player level", async () => {
    const game = await boot();
    game.press("2"); game.press("Enter"); game.press("Enter"); game.press("d"); game.press("Enter");
    expect(game.playing()).toBe(true);
    game.expectPauseAfterLimit();
  });

  // Bound, unbound, and keys the game handles and returns from early.
  it.each(["ArrowLeft", "w", " ", "q", "Shift", "m", "v", "f", "j", "i"])("starts the interval again on a new press of %j", async (key) => {
    const game = await boot();
    game.start();
    game.wait(90_000);
    game.press(key);
    game.expectPauseAfterLimit(FRAME);
  });

  it("counts from the latest of several presses", async () => {
    const game = await boot();
    game.start();
    for (let i = 0; i < 3; i++) {
      game.wait(100_000);
      game.press("a");
      expect(game.playing()).toBe(true);
    }
    game.expectPauseAfterLimit(FRAME);
  });

  it.each(["ArrowRight", "q"])("does not pause while %j is held and repeating, then counts from the last repeat", async (key) => {
    const game = await boot();
    game.start();
    game.down(key);
    for (let elapsed = 0; elapsed < 2.5 * LIMIT; elapsed += 500) {
      game.wait(500);
      game.down(key, true);
    }
    game.wait(FRAME);
    expect(game.playing()).toBe(true);
    game.expectPauseAfterLimit(FRAME);
  });

  it("releases held keys when it pauses, as a blur pause does", async () => {
    const game = await boot();
    game.start();
    game.down("ArrowRight"); // Never repeats and never comes up.
    game.wait(LIMIT + MARGIN);
    expect(game.pauseScreen()).toBe(true);
    game.press("p");
    const x = game.heroX();
    game.wait(1000);
    expect(game.heroX()).toBe(x);
  });

  it("starts a full interval after P resumes, without counting the time paused", async () => {
    const game = await boot();
    game.start();
    game.wait(100_000);
    game.press("p");
    expect(game.pauseScreen()).toBe(true);
    game.wait(2 * LIMIT);
    expect(game.pauseScreen()).toBe(true);
    game.press("p");
    expect(game.playing()).toBe(true);
    game.expectPauseAfterLimit(FRAME);
  });

  it("starts a full interval after resuming from its own pause", async () => {
    const game = await boot();
    game.start();
    game.wait(LIMIT + MARGIN);
    expect(game.pauseScreen()).toBe(true);
    game.wait(30_000);
    game.press("p");
    game.expectPauseAfterLimit(FRAME);
  });

  it("starts a full interval when the C countdown ends", async () => {
    const game = await boot();
    game.start();
    game.press("p");
    game.wait(LIMIT + MARGIN);
    game.press("c"); // The countdown takes 3 s, counted in frames after this one.
    game.wait(3000 - FRAME);
    expect(game.playing()).toBe(true);
    game.expectPauseAfterLimit();
  });

  it("leaves the title and hero-selection screens alone, and does not count the time spent there", async () => {
    const game = await boot();
    game.wait(LIMIT + 10_000);
    expect(game.onTitle()).toBe(true);
    expect(game.pauseScreen()).toBe(false);
    game.press("1");
    game.press("Enter");
    game.wait(LIMIT + 10_000);
    expect(game.hint()).toContain("←/→ choose · Enter confirm");
    expect(game.pauseScreen()).toBe(false);
    expect(game.title()).toBe("Super Kitties");
    game.press("Enter");
    expect(game.playing()).toBe(true);
    game.expectPauseAfterLimit();
  });

  it("does not carry an interval from a run left for the title into the next run", async () => {
    const game = await boot();
    game.start();
    game.wait(100_000);
    game.press("p"); game.press("t"); game.press("Enter");
    expect(game.onTitle()).toBe(true);
    game.wait(LIMIT + MARGIN);
    expect(game.pauseScreen()).toBe(false);
    game.start();
    game.expectPauseAfterLimit();
  });
});
