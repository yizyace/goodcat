// Plays the real game with a recording canvas and looks at the High Contrast
// contours around the boss: every stroke is kept with its colour and where on the
// canvas its path lands.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

afterEach(() => {
  restoreGame();
  vi.doUnmock("../src/highContrast");
});

const CONTRAST_KEY = "goodcat.highContrast";
const DARK = "#111827";
const LIGHT = "#fff";

type Point = { x: number; y: number };
type Paint = { op: string; style: string; width: number; alpha: number; path: number[]; text?: string };
type State = { m: number[]; fillStyle: unknown; strokeStyle: unknown; lineWidth: number; globalAlpha: number };

/** A canvas context that tracks transforms and state, and logs what gets painted. */
function recorder() {
  let state: State = { m: [1, 0, 0, 1, 0, 0], fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, globalAlpha: 1 };
  const stack: State[] = [];
  let path: number[] = [];
  const frame = { paints: [] as Paint[], translates: [] as Point[] };

  const add = (x: number, y: number) => {
    const [a, b, c, d, e, f] = state.m;
    path.push(a * x + c * y + e, b * x + d * y + f);
  };
  const box = (x: number, y: number, w: number, h: number) => { add(x, y); add(x + w, y); add(x, y + h); add(x + w, y + h); };
  const multiply = (a2: number, b2: number, c2: number, d2: number, e2: number, f2: number) => {
    const [a, b, c, d, e, f] = state.m;
    state.m = [a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f];
  };
  const paint = (op: "fill" | "stroke", points: number[], text?: string) => {
    const raw = op === "fill" ? state.fillStyle : state.strokeStyle;
    frame.paints.push({
      op, text, path: points, alpha: state.globalAlpha,
      style: typeof raw === "string" ? raw.toLowerCase() : "gradient",
      width: op === "stroke" ? state.lineWidth * Math.hypot(state.m[0], state.m[1]) : 0,
    });
  };
  const shape = (op: "fill" | "stroke", x: number, y: number, w: number, h: number) => {
    const saved = path;
    path = [];
    box(x, y, w, h);
    paint(op, path);
    path = saved;
  };
  const gradient = () => ({ addColorStop() {} });
  const methods: Record<string, (...args: any[]) => unknown> = {
    save: () => { stack.push({ ...state, m: [...state.m] }); },
    restore: () => { state = stack.pop() ?? state; },
    translate: (x, y) => { frame.translates.push({ x, y }); multiply(1, 0, 0, 1, x, y); },
    scale: (x, y) => multiply(x, 0, 0, y, 0, 0),
    rotate: (r) => multiply(Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0),
    transform: multiply,
    setTransform: (a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) => { state.m = [a, b, c, d, e, f]; },
    resetTransform: () => { state.m = [1, 0, 0, 1, 0, 0]; },
    beginPath: () => { path = []; },
    moveTo: add,
    lineTo: add,
    quadraticCurveTo: (cx, cy, x, y) => { add(cx, cy); add(x, y); },
    bezierCurveTo: (ax, ay, bx, by, x, y) => { add(ax, ay); add(bx, by); add(x, y); },
    arcTo: (ax, ay, bx, by) => { add(ax, ay); add(bx, by); },
    arc: (x, y, r) => box(x - r, y - r, 2 * r, 2 * r),
    ellipse: (x, y, rx, ry) => box(x - rx, y - ry, 2 * rx, 2 * ry),
    rect: box,
    roundRect: box,
    fill: () => paint("fill", path),
    stroke: () => paint("stroke", path),
    fillRect: (x, y, w, h) => shape("fill", x, y, w, h),
    strokeRect: (x, y, w, h) => shape("stroke", x, y, w, h),
    fillText: (text, x, y) => { const saved = path; path = []; add(x, y); paint("fill", path, String(text)); path = saved; },
    strokeText: (text, x, y) => { const saved = path; path = []; add(x, y); paint("stroke", path, String(text)); path = saved; },
    measureText: () => ({ width: 10 }),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
  };
  const context = new Proxy({} as any, {
    get: (_t, key: string) => methods[key] ?? (key in state ? state[key as keyof State] : () => {}),
    set: (_t, key: string, value) => { (state as any)[key] = value; return true; },
  });
  const clear = () => { frame.paints = []; frame.translates = []; };
  return { context, frame, clear };
}

async function start(contrast: boolean) {
  const canvas = recorder();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  // The shared harness keeps the key handlers to itself. This module is loaded
  // after the page stubs exist and before the game adds its handlers.
  vi.doMock("../src/highContrast", async () => {
    const add = window.addEventListener;
    (window as any).addEventListener = (type: string, fn: (event: unknown) => void) => {
      (listeners[type] ??= []).push(fn);
      (add as any)(type, fn);
    };
    return vi.importActual("../src/highContrast");
  });
  const game = await boot({ [HERO_KEY]: "luna", [CONTRAST_KEY]: String(contrast) }, null, canvas.context);
  const { frame, clear } = canvas;
  const emit = (type: "keydown" | "keyup", key: string) => (listeners[type] ?? []).forEach((fn) =>
    fn({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} }));
  const down = (key: string) => emit("keydown", key);
  const up = (key: string) => emit("keyup", key);
  const tick = () => { clear(); game.tick(); };
  /** Renders exactly one frame, with `key` freshly pressed for it if given. */
  const step = (key?: string) => {
    if (key) down(key);
    tick();
    if (key) up(key);
  };
  const press = (key: string) => { step(key); step(); };
  press("1");
  press("Enter");
  press("Enter");
  return { game, frame, down, up, step, press };
}

type Run = Awaited<ReturnType<typeof start>>;

const shows = (run: Run, text: string) => run.frame.paints.some((p) => p.text?.includes(text));

/** The boss sits 50px under the middle of its row of three stars. */
function bossAt(run: Run): Point | null {
  const t = run.frame.translates;
  for (let i = 0; i + 2 < t.length; i++) {
    const [a, b, c] = t.slice(i, i + 3);
    if (a.y === b.y && b.y === c.y && b.x - a.x === 18 && c.x - b.x === 18) return { x: b.x, y: b.y + 50 };
  }
  return null;
}

function bounds(p: Paint) {
  const xs = p.path.filter((_, i) => i % 2 === 0);
  const ys = p.path.filter((_, i) => i % 2 === 1);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  return { w: right - left, h: bottom - top, x: (left + right) / 2, y: (top + bottom) / 2, left, right, top, bottom };
}

const isContrast = (p: Paint) => p.op === "stroke" && p.text === undefined && (p.style === DARK || p.style === LIGHT || p.style === "#ffffff");

/**
 * A boss contour is a dark or light stroke centred on the boss and big enough to
 * go around it.
 */
function bossContours(run: Run) {
  const boss = bossAt(run);
  expect(boss, "a boss is on screen").not.toBeNull();
  const found = run.frame.paints.filter((p) => {
    if (!isContrast(p) || p.path.length === 0) return false;
    const b = bounds(p);
    // The hero's and a kitten's contours can pass close by; they are not the boss's.
    if ([[64, 59], [60, 55], [63.8, 62.35], [58, 56.55]].some(([w, h]) => Math.abs(b.w - w) < 0.01 && Math.abs(b.h - h) < 0.01)) return false;
    return b.w >= 50 && b.h >= 45 && b.w <= 160 && b.h <= 160 && Math.hypot(b.x - boss!.x, b.y - boss!.y) <= 20;
  });
  return { dark: found.filter((p) => p.style === DARK).length, light: found.filter((p) => p.style !== DARK).length };
}

function expectBossContours(run: Run, on: boolean) {
  const { dark, light } = bossContours(run);
  if (on) {
    expect(dark, `dark ${DARK} boss contour`).toBeGreaterThan(0);
    expect(light, `light ${LIGHT} boss contour`).toBeGreaterThan(0);
  } else {
    expect({ dark, light }).toEqual({ dark: 0, light: 0 });
  }
}

/** Walks into power orbs for the kittens, then runs the boss down. */
function play(run: Run, done: () => boolean, seen: (boss: Point | null) => void = () => {}) {
  const route = [[40, 40], [920, 40], [920, 140], [40, 140], [40, 240], [920, 240], [920, 340], [40, 340], [40, 440], [920, 440], [920, 540], [40, 540], [40, 600], [920, 600]];
  let held = "";
  let hero = { x: 480, y: 320 };
  let stop = 0;
  for (let n = 0; n < 40_000 && !done(); n++) {
    run.step();
    const t = run.frame.translates;
    const at = t.findLastIndex((p, i) => t[i + 1]?.x === 0 && Math.abs(t[i + 1].y) <= 2 && p.x > 0);
    if (at >= 0) hero = t[at];
    const here = bossAt(run);
    seen(here);
    const boss = n % 1200 < 600 ? here : null;
    if (!boss && Math.hypot(route[stop][0] - hero.x, route[stop][1] - hero.y) < 24) stop = (stop + 1) % route.length;
    const target = boss ?? { x: route[stop][0], y: route[stop][1] };
    // One axis at a time, the longer one first.
    const dx = target.x - hero.x, dy = target.y - hero.y;
    const key = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "ArrowRight" : "ArrowLeft") : (dy > 0 ? "ArrowDown" : "ArrowUp");
    if (key !== held) {
      if (held) run.up(held);
      run.down(key);
      held = key;
    }
  }
  if (held) run.up(held);
  expect(done(), "the bot reached its goal").toBe(true);
}

const toNight = (run: Run) => play(run, () => shows(run, "Level 2 of") && bossAt(run) !== null);

/** A short fingerprint, so an expected rendering or run fits on one line. */
function digest(value: unknown): string {
  const text = JSON.stringify(value, (_k, v) => (typeof v === "number" ? Math.round(v * 10) / 10 : v));
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash.toString(16);
}

describe("boss contours with High Contrast off", () => {
  it("adds none by day or by night, and paints both frames as before", async () => {
    const run = await start(false);
    expect(shows(run, "Level 1 of")).toBe(true);
    expectBossContours(run, false);
    const day = digest(run.frame.paints);
    toNight(run);
    expectBossContours(run, false);
    // Recorded from the rendering before boss contours existed.
    expect({ day, night: digest(run.frame.paints) }).toEqual(BASELINE_FRAMES);
  }, 120_000);
});

describe("boss contours with High Contrast on", () => {
  it("surrounds Mr. Puppypaws by day and the Cat Burglar by night", async () => {
    const run = await start(true);
    expect(shows(run, "Level 1 of")).toBe(true);
    expectBossContours(run, true);
    toNight(run);
    expectBossContours(run, true);
  }, 120_000);

  it.each([
    ["Mr. Puppypaws", false],
    ["the Cat Burglar", true],
  ])("follows V on the next frame around %s, in play and paused", async (_name, night) => {
    const run = await start(false);
    if (night) toNight(run);
    else run.step();
    expectBossContours(run, false);

    for (const on of [true, false]) {
      run.step("v");
      expect(shows(run, "PAUSED")).toBe(false);
      expectBossContours(run, on);
      run.step();
    }

    run.press("p");
    const where = bossAt(run);
    for (const on of [true, false, true]) {
      run.step("v");
      expect(shows(run, "PAUSED")).toBe(true);
      expect(shows(run, `Level ${night ? 2 : 1} of`)).toBe(true);
      expect(bossAt(run)).toEqual(where);
      expectBossContours(run, on);
      run.step();
    }
  }, 120_000);
});

describe("the other contours", () => {
  /** Strokes of one exact contour: colour, line width and size. */
  const count = (run: Run, style: string, width: number, w: number, h: number) =>
    run.frame.paints.filter((p) => {
      if (p.op !== "stroke" || p.style !== style || Math.abs(p.width - width) > 0.01) return false;
      const b = bounds(p);
      return Math.abs(b.w - w) < 0.01 && Math.abs(b.h - h) < 0.01;
    }).length;
  const contours = (run: Run) => ({
    hero: [count(run, DARK, 4, 64, 59), count(run, LIGHT, 2, 60, 55)],
    // Kittens are drawn at 1.45 times their size.
    kittens: [count(run, DARK, 5.8, 63.8, 62.35), count(run, LIGHT, 2.9, 58, 56.55)],
    powerBalls: [count(run, DARK, 1.5, 42, 42), count(run, LIGHT, 1.5, 36, 36)],
  });

  it("keeps the paired contours on the hero, the kittens and the power ball", async () => {
    const run = await start(true);
    run.step();
    const { hero, kittens, powerBalls } = contours(run);
    expect(hero).toEqual([1, 1]);
    expect(kittens[0]).toBeGreaterThan(0);
    expect(kittens[1]).toBe(kittens[0]);
    expect(powerBalls[0]).toBeGreaterThan(0);
    expect(powerBalls[1]).toBe(powerBalls[0]);

    run.step("v");
    expect(contours(run)).toEqual({ hero: [0, 0], kittens: [0, 0], powerBalls: [0, 0] });
  });
});

describe("boss movement and capture", () => {
  it.each([false, true])("runs level 1 as before with High Contrast enabled: %s", async (contrast) => {
    const run = await start(contrast);
    const trail: (Point | null)[] = [];
    let clearedOn = -1;
    play(run, () => shows(run, "Level 2 of"), (boss) => {
      trail.push(boss);
      if (clearedOn < 0 && shows(run, "Level 1 cleared!")) clearedOn = trail.length;
    });
    expect(clearedOn, "level 1 completed after the boss was caught").toBeGreaterThan(0);
    expect(trail[clearedOn - 1], "the boss is no longer drawn after capture").toBeNull();
    // Recorded before boss contours existed: every boss position, the catch and the score.
    expect({ frames: trail.length, caughtOn: clearedOn, score: run.game.header(), trail: digest(trail) }).toEqual(BASELINE_RUN);
  }, 120_000);
});

const BASELINE_FRAMES = { day: "722b8a98", night: "8c1d46ea" };
const BASELINE_RUN = { frames: 3950, caughtOn: 3793, score: "13,079", trail: "aa7d1b99" };
