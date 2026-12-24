// Movement keys played through the real page: src/main is booted with a stubbed
// DOM, keys go to its window listeners, frames are stepped by hand and the
// heroes' positions are read from where the real render path draws them.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Point = { x: number; y: number };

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

async function boot(players: 1 | 2) {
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

  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  // A hero is drawn at its position, moved by its little bob, turned to face
  // left or right, and then painted starting with its cape.
  const { CHARACTERS } = await import("../src/gameplay");
  const capes = new Set(CHARACTERS.map((c) => c.cape));
  let calls: (Point & { op: string })[] = [];
  let found: Point[] = [];
  const own: Record<string | symbol, unknown> = {
    translate: (x: number, y: number) => { calls.push({ op: "translate", x, y }); },
    scale: (x: number, y: number) => { calls.push({ op: "scale", x, y }); },
  };
  Object.defineProperty(own, "fillStyle", {
    set(value: string) {
      if (!capes.has(value)) return;
      const [at, bob, turn] = calls.slice(-3);
      if (at?.op === "translate" && bob?.op === "translate" && bob.x === 0 && turn?.op === "scale" && Math.abs(turn.x) === 1) found.push({ x: at.x, y: at.y });
    },
  });
  const context = anything(own);
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", style: anything(),
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const elements = new Map<string, any>();
  const canvas = element({ width: 960, height: 640, getContext: () => context });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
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

  function tick(frames = 1) {
    for (let i = 0; i < frames; i++) {
      calls = [];
      found = [];
      vi.advanceTimersByTime(16);
      const run = nextFrame!;
      nextFrame = null;
      run((time += 16));
    }
  }
  const event = (key: string, repeat = false) => ({ key, repeat, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  const down = (...keys: string[]) => keys.forEach((k) => listeners.keydown.forEach((fn) => fn(event(k))));
  const repeat = (...keys: string[]) => keys.forEach((k) => listeners.keydown.forEach((fn) => fn(event(k, true))));
  const up = (...keys: string[]) => keys.forEach((k) => listeners.keyup.forEach((fn) => fn(event(k))));
  const press = (key: string) => { down(key); tick(); up(key); tick(); };

  function start(count: 1 | 2) {
    press(String(count));
    press("Enter"); // player count
    for (let i = 0; i < count; i++) press("Enter"); // one hero each
  }

  function heroes(count = players): Point[] {
    expect(found, "heroes drawn this frame").toHaveLength(count);
    return found;
  }

  /** Runs `action` and returns how far each hero moved while it ran. */
  function moved(action: () => void): Point[] {
    const before = heroes();
    action();
    return heroes().map((p, i) => ({ x: p.x - before[i].x, y: p.y - before[i].y }));
  }

  const FRAMES = 20;
  /** Holds keys from rest, then releases them and lets the heroes coast to a stop. */
  const hold = (...keys: string[]) => moved(() => { down(...keys); tick(FRAMES); up(...keys); tick(60); });

  tick();
  start(players);
  return { tick, down, up, repeat, press, start, heroes, moved, hold };
}

// Distance covered by one hold: speed 3.4 eased in by 0.35 a frame for 20
// frames, plus the matching coast, which adds up to exactly 20 full steps.
const STEP = 3.4 * 20;
const DIAGONAL = STEP * Math.SQRT1_2;

function expectMove(actual: Point, x: number, y: number) {
  expect(actual.x).toBeCloseTo(x, 1);
  expect(actual.y).toBeCloseTo(y, 1);
}

const DIRECTIONS = [
  ["up", "w", "ArrowUp", 0, -1],
  ["left", "a", "ArrowLeft", -1, 0],
  ["down", "s", "ArrowDown", 0, 1],
  ["right", "d", "ArrowRight", 1, 0],
] as const;

describe("one player: either key set moves the kitty", () => {
  it.each(DIRECTIONS)("moves %s with %s", async (_name, wasd, _arrow, x, y) => {
    const game = await boot(1);
    expectMove(game.hold(wasd)[0], x * STEP, y * STEP);
  });

  it.each(DIRECTIONS)("moves %s with the arrow key", async (_name, _wasd, arrow, x, y) => {
    const game = await boot(1);
    expectMove(game.hold(arrow)[0], x * STEP, y * STEP);
  });

  it("accepts capital letters, as sent with Caps Lock on", async () => {
    const game = await boot(1);
    expectMove(game.hold("W")[0], 0, -STEP);
    expectMove(game.hold("D")[0], STEP, 0);
  });

  it("switches between the sets during play", async () => {
    const game = await boot(1);
    expectMove(game.hold("ArrowRight")[0], STEP, 0);
    expectMove(game.hold("a")[0], -STEP, 0);
    expectMove(game.hold("ArrowUp")[0], 0, -STEP);
    expectMove(game.hold("s")[0], 0, STEP);
  });

  it("hands over from one set to the other without stopping", async () => {
    const game = await boot(1);
    const [move] = game.moved(() => {
      game.down("ArrowRight"); game.tick(10);
      game.down("d"); game.up("ArrowRight"); game.tick(10);
      game.up("d"); game.tick(60);
    });
    expectMove(move, STEP, 0);
  });

  it("combines one direction from each set into a normalized diagonal", async () => {
    const game = await boot(1);
    expectMove(game.hold("ArrowUp", "d")[0], DIAGONAL, -DIAGONAL);
    expectMove(game.hold("s", "ArrowLeft")[0], -DIAGONAL, DIAGONAL);
  });

  it("keeps both sets after a restart", async () => {
    const game = await boot(1);
    game.press("p");
    game.press("r");
    game.press("Enter");
    game.press("p");
    expectMove(game.hold("a")[0], -STEP, 0);
    expectMove(game.hold("ArrowRight")[0], STEP, 0);
  });
});

describe("one player: opposing keys cancel", () => {
  it.each([
    ["ArrowUp", "ArrowDown"], ["ArrowLeft", "ArrowRight"],
    ["w", "s"], ["a", "d"],
    ["ArrowUp", "s"], ["w", "ArrowDown"], ["ArrowLeft", "d"], ["a", "ArrowRight"],
  ])("%s with %s", async (first, second) => {
    const game = await boot(1);
    expectMove(game.hold(first, second)[0], 0, 0);
  });

  it("cancels one axis only, even when two keys push one way", async () => {
    const game = await boot(1);
    expectMove(game.hold("ArrowUp", "w", "s", "d")[0], STEP, 0);
  });
});

describe("one player: the same direction from both sets", () => {
  it.each(DIRECTIONS)("is no faster %s", async (_name, wasd, arrow, x, y) => {
    const game = await boot(1);
    expectMove(game.hold(wasd, arrow)[0], x * STEP, y * STEP);
  });

  it("does not skew a diagonal", async () => {
    const game = await boot(1);
    expectMove(game.hold("ArrowUp", "w", "ArrowRight")[0], DIAGONAL, -DIAGONAL);
  });

  it.each([["w", "ArrowUp"], ["ArrowUp", "w"]])("keeps moving when %s is released before %s", async (first, second) => {
    const game = await boot(1);
    const [move] = game.moved(() => {
      game.down(first, second); game.tick(10);
      game.up(first); game.tick(10);
      game.up(second); game.tick(60);
    });
    expectMove(move, 0, -STEP);
  });
});

describe.each([["w", "a"], ["ArrowUp", "ArrowLeft"]])("one player: pause with %s and %s", (up, left) => {
  it("does not move for keys pressed while paused, even once resumed and still held", async () => {
    const game = await boot(1);
    game.press("p");
    expectMove(game.moved(() => { game.down(up, left); game.tick(30); })[0], 0, 0);
    expectMove(game.moved(() => { game.press("p"); game.repeat(up, left); game.tick(30); })[0], 0, 0);
    game.up(up, left);
    expectMove(game.hold(up)[0], 0, -STEP);
  });

  it("does not move while paused with keys held from before", async () => {
    const game = await boot(1);
    game.down(up);
    game.tick(10);
    game.press("p");
    expectMove(game.moved(() => { game.repeat(up); game.tick(30); game.down(left); game.tick(30); })[0], 0, 0);
    game.up(up, left);
    expectMove(game.moved(() => game.tick(30))[0], 0, 0);
    game.press("p");
    game.tick(60); // the speed it had when paused runs out
    expectMove(game.moved(() => game.tick(30))[0], 0, 0);
    expectMove(game.hold(left)[0], -STEP, 0);
  });

  it("does not move during the resume countdown", async () => {
    const game = await boot(1);
    game.press("p");
    game.press("c");
    expectMove(game.moved(() => { game.down(up, left); game.tick(60); })[0], 0, 0);
    game.up(up, left);
    game.tick(200);
    expectMove(game.hold(left)[0], -STEP, 0);
  });
});

function expectOnly(moves: Point[], player: 0 | 1, x: number, y: number) {
  expectMove(moves[player], x, y);
  expectMove(moves[1 - player], 0, 0);
}

describe("two players keep their own keys", () => {
  it.each(DIRECTIONS)("moves only the owner %s", async (_name, wasd, arrow, x, y) => {
    const game = await boot(2);
    expectOnly(game.hold(arrow), 0, x * STEP, y * STEP);
    expectOnly(game.hold(wasd), 1, x * STEP, y * STEP);
  });

  it("does not cancel or combine across players", async () => {
    const game = await boot(2);
    const [one, two] = game.hold("ArrowUp", "ArrowRight", "s", "a");
    expectMove(one, DIAGONAL, -DIAGONAL);
    expectMove(two, -DIAGONAL, DIAGONAL);
  });

  it("still separates the keys after a one-player game", async () => {
    const game = await boot(1);
    game.hold("w");
    game.press("Escape");
    game.start(2);
    const positions = () => game.heroes(2).map((p) => ({ ...p }));
    for (const [key, owner] of [["ArrowDown", 0], ["s", 1]] as const) {
      const before = positions();
      game.down(key); game.tick(20); game.up(key); game.tick(60);
      expectOnly(positions().map((p, i) => ({ x: p.x - before[i].x, y: p.y - before[i].y })), owner, 0, STEP);
    }
  });
});
