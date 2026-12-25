// Plays the real game into the first night level, holds a kitten and reads the
// beam, rings and stars off the canvas calls, with reduced motion off and on.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

type Op = [string, ...any[]];
type Point = { x: number; y: number };

const WIDTH = 960;
const STAR_SPOTS = Array.from({ length: 50 }, (_, i) => ({ x: (i * 137) % WIDTH, y: (i * 89) % 320 }));
const RING_STYLE = /^rgba\(190, 110, 255, ([\d.e+-]+)\)$/;

const alphaOf = (style: unknown): number => Number(/,\s*([\d.e+-]+)\)$/.exec(String(style))?.[1] ?? NaN);

/**
 * Boots through tests/realGame.ts. The mock factory runs after its page stubs
 * exist and before src/main.ts does, which is where this adds its own.
 */
async function start(reduced: boolean) {
  let ops: Op[] = [];
  let matches = reduced;
  const changes = new Set<(event: { matches: boolean }) => void>();
  const keyListeners: Record<string, ((event: unknown) => void)[]> = { keydown: [], keyup: [] };

  vi.doMock("../src/reducedMotion", async () => {
    const page = window as any;
    page.matchMedia = (query: string) => {
      const motion = query.includes("prefers-reduced-motion");
      return {
        get matches() { return motion && matches; },
        addEventListener: (_: string, fn: any) => { if (motion) changes.add(fn); },
        removeEventListener: (_: string, fn: any) => { changes.delete(fn); },
      };
    };
    const listen = page.addEventListener;
    page.addEventListener = (type: string, fn: (event: unknown) => void) => {
      keyListeners[type]?.push(fn);
      listen(type, fn);
    };
    const canvas = document.getElementById("game") as any;
    const inner = canvas.getContext("2d");
    const recorder = new Proxy({} as any, {
      get: (_, key: string) => (...args: unknown[]) => { ops.push([key, ...args]); return inner[key](...args); },
      set: (_, key: string, value) => { ops.push([`${key}=`, value]); inner[key] = value; return true; },
    });
    canvas.getContext = () => recorder;
    // Keep only the calls of the latest frame.
    const request = globalThis.requestAnimationFrame;
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => request(
      fn.name === "frame" ? function frame(time: number) { ops = []; fn(time); } : fn,
    ));
    return vi.importActual("../src/reducedMotion");
  });

  const game = await boot({ [HERO_KEY]: "bitsy" });

  const down = new Set<string>();
  function steer(keys: string[]) {
    const send = (type: "keydown" | "keyup", key: string) => keyListeners[type].forEach((fn) => fn(
      { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} },
    ));
    for (const key of [...down]) if (!keys.includes(key)) { send("keyup", key); down.delete(key); }
    for (const key of keys) if (!down.has(key)) { send("keydown", key); down.add(key); }
  }
  const ticks = (count: number) => { for (let i = 0; i < count; i++) game.tick(); };

  function stars() {
    const found: { x: number; y: number; radius: number; alpha: number }[] = [];
    let fill: unknown;
    for (const [name, ...args] of ops) {
      if (name === "fillStyle=") fill = args[0];
      if (name !== "arc") continue;
      const [x, y, radius] = args;
      const spot = STAR_SPOTS[found.length];
      if (spot && x === spot.x && y === spot.y) found.push({ x, y, radius, alpha: alphaOf(fill) });
    }
    return found;
  }

  function rings() {
    const found: { x: number; y: number; radius: number; alpha: number }[] = [];
    let style = "";
    let arc: number[] | null = null;
    for (const [name, ...args] of ops) {
      if (name === "strokeStyle=") style = String(args[0]);
      else if (name === "beginPath") arc = null;
      else if (name === "arc") arc = args;
      else if (name === "stroke" && arc && RING_STYLE.test(style)) {
        found.push({ x: arc[0], y: arc[1], radius: arc[2], alpha: Number(RING_STYLE.exec(style)![1]) });
      }
    }
    return found;
  }

  /** Kittens are the only things drawn at 1.45 times their size. */
  function kittens(): Point[] {
    return ops.flatMap(([name, x, y], i) =>
      name === "translate" && ops[i + 2]?.[0] === "scale" && ops[i + 2][1] === 1.45 ? [{ x, y }] : []);
  }

  /** A hero is drawn at its position and then moved only by its little bob. */
  function hero(): Point {
    const moves = ops.filter(([name]) => name === "translate");
    const at = moves.findLastIndex((move, i) => moves[i + 1]?.[1] === 0 && Math.abs(moves[i + 1][2]) <= 2 && move[1] > 0);
    expect(at, "the hero is drawn").toBeGreaterThanOrEqual(0);
    return { x: moves[at][1], y: moves[at][2] };
  }

  /** The drawing that starts at the hero and is turned toward the held kitten. */
  function beam() {
    const ring = rings()[0];
    expect(ring, "a kitten is held").toBeDefined();
    const at = ops.findIndex(([name, x, y], i) => {
      if (name !== "translate" || ops[i + 1]?.[0] !== "rotate") return false;
      return Math.abs(ops[i + 1][1] - Math.atan2(ring.y - y, ring.x - x)) < 1e-9;
    });
    expect(at, "a beam points from somewhere to the held kitten").toBeGreaterThanOrEqual(0);
    const from = { x: ops[at][1] as number, y: ops[at][2] as number };
    const length = Math.hypot(ring.x - from.x, ring.y - from.y);
    const shape: Op[] = [];
    let style: unknown;
    let width = 0;
    let path: number[][] = [];
    let reaches = false;
    for (const [name, ...args] of ops.slice(at + 2)) {
      if (name === "restore") break;
      if (name === "strokeStyle=") style = args[0];
      if (name === "lineWidth=") width = args[0];
      if (name === "beginPath") path = [];
      if (name === "moveTo" || name === "lineTo") path.push(args);
      if (name === "moveTo" || name === "lineTo" || name === "arc") shape.push([name, ...args]);
      if (name === "fillStyle=" && typeof args[0] === "string") shape.push([name, args[0]]);
      if (name === "stroke" && typeof style === "string" && alphaOf(style) > 0 && width > 0 && path.length > 1) {
        reaches ||= Math.abs(path[0][0]) < 1 && Math.abs(path[path.length - 1][0] - length) < 1;
      }
    }
    expect(reaches, "a visible line runs all the way from hero to kitten").toBe(true);
    const offLine = Math.max(0, ...shape.filter(([name]) => !name.endsWith("=")).map((op) => Math.abs(op[2])));
    return { from, to: { x: ring.x, y: ring.y }, length, shape, offLine };
  }

  /** The three decorations as last drawn, checked to be on screen. */
  function decorations() {
    const sky = stars();
    expect(sky).toHaveLength(50);
    for (const star of sky) {
      expect(star.radius).toBeGreaterThan(0);
      expect(star.alpha).toBeGreaterThan(0.1);
    }
    const halo = rings();
    expect(halo.length).toBeGreaterThan(0);
    for (const ring of halo) expect(ring.radius).toBeGreaterThan(0);
    expect(Math.max(...halo.map((ring) => ring.alpha))).toBeGreaterThan(0.1);
    return { stars: sky, rings: halo, beam: beam() };
  }

  const toward = (from: Point, to: Point) => [
    ...(to.x - from.x > 6 ? ["ArrowRight"] : []), ...(from.x - to.x > 6 ? ["ArrowLeft"] : []),
    ...(to.y - from.y > 6 ? ["ArrowDown"] : []), ...(from.y - to.y > 6 ? ["ArrowUp"] : []),
  ];

  /** Finishes the day level, then walks up to a night kitten until it is held. */
  function holdKittenAtNight() {
    game.start();
    game.finishRun(() => stars().length === 50);
    for (let frame = 0; frame < 600 && rings().length === 0; frame++) {
      const me = hero();
      const [nearest] = kittens().sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
      steer(toward(me, nearest));
      game.tick();
    }
    steer([]);
    ticks(90); // long enough for the hero to stop coasting
    expect(rings().length, "a kitten is held").toBeGreaterThan(0);
  }

  function setReduced(next: boolean) {
    expect(changes.size, "the game listens for preference changes").toBeGreaterThan(0);
    matches = next;
    for (const change of changes) change({ matches: next });
  }

  return { ...game, steer, ticks, toward, hero, kittens, rings, decorations, holdKittenAtNight, setReduced };
}

type Run = Awaited<ReturnType<typeof start>>;

function expectStill(run: Run) {
  const before = run.decorations();
  expect(before.beam.offLine).toBeCloseTo(0, 6);
  // Several spans, so that no animation period can line up with all of them.
  for (const frames of [1, 17, 40]) {
    run.ticks(frames);
    expect(run.decorations()).toEqual(before);
  }
}

function expectMoving(run: Run) {
  const before = run.decorations();
  run.ticks(17);
  const after = run.decorations();
  expect(after.beam.to).toEqual(before.beam.to);
  expect(before.beam.offLine).toBeGreaterThan(1);
  expect(after.beam.shape).not.toEqual(before.beam.shape);
  expect(after.rings.map((ring) => ring.radius)).not.toEqual(before.rings.map((ring) => ring.radius));
  expect(after.rings.map((ring) => ring.alpha)).not.toEqual(before.rings.map((ring) => ring.alpha));
  expect(after.stars.map((star) => star.alpha)).not.toEqual(before.stars.map((star) => star.alpha));
}

afterEach(() => {
  vi.doUnmock("../src/reducedMotion");
  restoreGame();
});

describe("reduced motion for the held-kitten beam, rings and night stars", { timeout: 60_000 }, () => {
  it("draws all three still when the game starts with reduced motion", async () => {
    const run = await start(true);
    run.holdKittenAtNight();
    expectStill(run);
  });

  it("keeps all three animating with reduced motion off", async () => {
    const run = await start(false);
    run.holdKittenAtNight();
    expectMoving(run);
  });

  it("freezes and resumes as the preference changes during play", async () => {
    const run = await start(false);
    run.holdKittenAtNight();
    expectMoving(run);
    run.setReduced(true);
    run.tick();
    expectStill(run);
    run.setReduced(false);
    run.tick();
    expectMoving(run);
  });

  it("keeps the still beam joined to a moving hero, and holds and rescues as before", async () => {
    async function play(reduced: boolean) {
      const run = await start(reduced);
      run.holdKittenAtNight();
      const before = run.decorations().beam;
      const me = run.hero();
      // Step sideways to the beam, which stays within reach of the kitten.
      const side = { x: me.x - (before.to.y - me.y), y: me.y + (before.to.x - me.x) };
      const clamped = { x: Math.max(30, Math.min(930, side.x)), y: Math.max(30, Math.min(610, side.y)) };
      run.steer(run.toward(me, clamped));
      run.ticks(10);
      run.steer([]);
      run.ticks(90);
      const moved = run.decorations().beam;
      expect(moved.from).not.toEqual(before.from);
      // The hero is drawn where the beam starts, and the kitten has not moved.
      expect(Math.hypot(moved.from.x - run.hero().x, moved.from.y - run.hero().y)).toBeLessThan(1);
      expect(moved.to).toEqual(before.to);
      if (reduced) expect(moved.offLine).toBeCloseTo(0, 6);

      const score = run.header();
      const count = run.kittens().length;
      for (let frame = 0; frame < 300 && run.kittens().length === count; frame++) {
        run.steer(run.toward(run.hero(), before.to));
        run.tick();
      }
      run.steer([]);
      expect(run.kittens()).toHaveLength(count - 1);
      expect(run.header()).not.toBe(score);
      const result = { from: before.from, moved: moved.from, kitten: before.to, score: run.header(), left: run.kittens().length };
      vi.doUnmock("../src/reducedMotion");
      restoreGame();
      return result;
    }
    expect(await play(true)).toEqual(await play(false));
  });
});
