// Boots the real game on stub page objects and plays it with keys. Only Luna's
// moonlight is widened, so that a run can reach the score screen in a test.
import { expect, vi } from "vitest";

export const SCOREBOARD_KEY = "goodcat.scoreboard.v1";
export const HERO_KEY = "goodcat.lastHero.player1";

export function restoreGame() {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock("../src/gameplay");
}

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

/**
 * `unsaved` is what every key without a stored value reads as. It puts an invalid
 * value wherever the game keeps a preference, without the test naming the key.
 */
export async function boot(initial: Record<string, string> = {}, unsaved: string | null = null) {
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

  const data = new Map(Object.entries(initial));
  const storage = {
    getItem: (k: string) => data.get(k) ?? unsaved,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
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
  // Keeps what the game writes to the canvas style, through either way of writing it.
  const canvasStyle: any = anything({
    cursor: "",
    setProperty: (name: string, value: string) => { canvasStyle[name] = value; },
    removeProperty: (name: string) => { canvasStyle[name] = ""; },
  });
  const canvasListeners: Record<string, ((event: unknown) => void)[]> = {};
  const documentListeners: Record<string, ((event: unknown) => void)[]> = {};
  const canvas = element({
    width: 960, height: 640, getContext: () => context, style: canvasStyle,
    addEventListener: (type: string, fn: (event: unknown) => void) => { (canvasListeners[type] ??= []).push(fn); },
  });
  const byId = (id: string) => {
    if (id === "game") return canvas;
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", {
    getElementById: byId,
    documentElement: element(),
    createElement: () => element(),
    addEventListener: (type: string, fn: (event: unknown) => void) => { (documentListeners[type] ??= []).push(fn); },
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: ((time: number) => void) | null = null;
  let otherFrames: ((time: number) => void)[] = [];
  /** The game loop, then whatever else asked for this frame. */
  function runFrame() {
    const run = nextFrame!;
    const others = otherFrames;
    nextFrame = null;
    otherFrames = [];
    run(time);
    others.forEach((fn) => fn(time));
  }
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    else otherFrames.push(fn);
    return 1;
  });
  await import("../src/main");

  function tick() {
    drawn = [];
    points = [];
    vi.advanceTimersByTime(16);
    time += 16;
    runFrame();
  }
  const event = (key: string) => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  const down = (key: string) => listeners.keydown.forEach((fn) => fn(event(key)));
  const up = (key: string) => listeners.keyup.forEach((fn) => fn(event(key)));
  function press(key: string) { down(key); tick(); up(key); tick(); }
  function hold(key: string, frames: number, done: () => boolean = () => false) {
    down(key);
    for (let i = 0; i < frames && !done(); i++) tick();
    up(key);
  }
  tick();

  /** Lets time pass in frames, with the clock and the timers kept together. */
  function wait(ms: number) {
    for (let left = ms; left > 0; left -= 16) {
      const step = Math.min(16, left);
      time += step;
      vi.advanceTimersByTime(step);
      runFrame();
    }
  }
  let mouseX = 100;
  /** One mouse movement over the canvas, as a browser sends it: it bubbles to the page. */
  function moveMouse() {
    mouseX += 7;
    for (const type of ["pointermove", "mousemove"]) {
      const moved = { type, pointerType: "mouse", target: canvas, clientX: mouseX, clientY: 10, movementX: 7, movementY: 0, preventDefault() {} };
      for (const on of [canvasListeners, documentListeners, listeners]) on[type]?.forEach((fn) => fn(moved));
    }
  }
  const blur = () => { listeners.blur?.forEach((fn) => fn({})); tick(); };

  const header = (): string => String(byId("score").textContent);
  const shows = (text: string) => drawn.some((d) => d.includes(text));
  const onScoreScreen = () => shows("Final score:");

  /** Walks the city until the header shows a score. */
  function earnPoints() {
    const scored = () => header() !== "0";
    hold("ArrowUp", 90, scored);
    hold("ArrowLeft", 130, scored);
    for (let row = 0; row < 24 && !scored(); row++) {
      hold(row % 2 ? "ArrowLeft" : "ArrowRight", 280, scored);
      hold(row % 16 < 8 ? "ArrowDown" : "ArrowUp", 14, scored);
    }
    expect(header()).not.toBe("0");
    return header();
  }

  /** The boss is the thing with three stars in a row above it. */
  function bossAt() {
    for (let i = 0; i + 2 < points.length; i++) {
      const [a, b, c] = points.slice(i, i + 3);
      if (a.y === b.y && b.y === c.y && b.x - a.x === 18 && c.x - b.x === 18) return { x: b.x, y: b.y + 50 };
    }
    return null;
  }

  /** Plays every level: walk into orbs for the kittens, then run down the boss. */
  function finishRun() {
    let hero = { x: 480, y: 320 };
    const held = new Set<string>();
    const steer = (keys: string[]) => {
      for (const k of [...held]) if (!keys.includes(k)) { up(k); held.delete(k); }
      for (const k of keys) if (!held.has(k)) { down(k); held.add(k); }
    };
    const route = [[40, 40], [920, 40], [920, 140], [40, 140], [40, 240], [920, 240], [920, 340], [40, 340], [40, 440], [920, 440], [920, 540], [40, 540], [40, 600], [920, 600]];
    let stop = 0;
    for (let frame = 0; frame < 150_000 && !onScoreScreen(); frame++) {
      tick();
      // A hero is drawn at its position and then moved only by its little bob.
      const at = points.findLastIndex((p, i) => points[i + 1]?.x === 0 && Math.abs(points[i + 1].y) <= 2 && p.x > 0);
      if (at >= 0) hero = points[at];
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
    expect(onScoreScreen(), "the bot reached the score screen").toBe(true);
  }

  /** The three letters in the score-entry slots, as drawn. */
  function initials() {
    const prompt = drawn.indexOf("Enter your initials:");
    expect(prompt, "the initials are being asked for").toBeGreaterThanOrEqual(0);
    return drawn.slice(prompt + 1).filter((d) => /^[A-Z]$/.test(d)).slice(0, 3).join("");
  }

  return {
    press, tick, initials, wait, moveMouse, blur,
    /** The pointer style of the game canvas. */
    cursor: (): string => String(canvasStyle.cursor),
    /** Everything in storage, as a reload would find it. */
    stored: (): Record<string, string> => Object.fromEntries(data), header, shows, earnPoints, finishRun, onScoreScreen,
    board: () => data.get(SCOREBOARD_KEY),
    onTitle: () => shows("How many players?"),
    start() { press("1"); press("Enter"); press("Enter"); },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;
