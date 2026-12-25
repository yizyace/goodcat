// Boots the real game, picks up a real power-up as Ginny and records what the
// game paints on the canvas for every claw slash, frame by frame.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./ginnyLowFlash.realGame";

afterEach(restoreGame);

const LOW_FLASH_KEY = "goodcat.lowFlash";
const FRAME_MS = 16;
const LIFETIME_MS = 2000;
/** Frames between two slashes: the first frame at or after 1500 ms. */
const INTERVAL_MS = 1504;

type Paint = {
  kind: string;
  rotation: number;
  shape: number[];
  /** Effective alpha of the colour, or of each gradient stop. */
  alphas: number[];
  colors: string[];
  lineWidth: number;
  shadowBlur: number;
  shadowColor: string;
};
type Slash = { x: number; y: number; paints: Paint[] };

const round = (n: number) => Math.round(n * 1e6) / 1e6 || 0;

function parse(color: string): { rgb: string; alpha: number } {
  const rgba = /^rgba?\(([^,]+),([^,]+),([^,]+)(?:,([^)]+))?\)$/.exec(color);
  expect(rgba, `slash colour ${color}`).not.toBeNull();
  const [, r, g, b, a = "1"] = rgba!;
  return { rgb: [r, g, b].map(Number).join(","), alpha: Math.max(0, Math.min(1, Number(a))) };
}

/** Follows enough canvas state to know what was painted inside the slashes' ±45° frames. */
function recorder() {
  const slashes = new Map<number, Slash>();
  const defaults = { x: 0, y: 0, rotation: 0, group: 0 };
  let at = { ...defaults };
  let groups = 0;
  let path: number[] = [];
  const stack: { at: typeof defaults; style: Record<string, unknown> }[] = [];
  const STYLE = ["fillStyle", "strokeStyle", "lineWidth", "shadowBlur", "shadowColor", "globalAlpha"];

  function install(ctx: Record<string | symbol, any>) {
    Object.assign(ctx, { fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, shadowBlur: 0, shadowColor: "rgba(0, 0, 0, 0)", globalAlpha: 1 });
    const also = (name: string, fn: (...args: any[]) => void) => {
      const before = ctx[name];
      ctx[name] = (...args: any[]) => { fn(...args); return before?.(...args); };
    };
    also("save", () => stack.push({ at: { ...at }, style: Object.fromEntries(STYLE.map((k) => [k, ctx[k]])) }));
    also("restore", () => {
      const saved = stack.pop();
      if (saved) { at = saved.at; Object.assign(ctx, saved.style); }
    });
    also("translate", (x: number, y: number) => { at = { ...at, x: at.x + x, y: at.y + y, group: ++groups }; });
    also("rotate", (angle: number) => { at.rotation += angle; });
    ctx.createLinearGradient = (...line: number[]) => {
      const stops: [number, string][] = [];
      return { line, stops, addColorStop: (offset: number, color: string) => { stops.push([offset, color]); } };
    };
    also("beginPath", () => { path = []; });
    also("moveTo", (x: number, y: number) => path.push(x, y));
    also("lineTo", (x: number, y: number) => path.push(x, y));

    const paint = (kind: "fillRect" | "fill" | "stroke", shape: number[]) => {
      if (Math.abs(Math.abs(at.rotation) - Math.PI / 4) > 1e-9) return;
      const style = kind === "stroke" ? ctx.strokeStyle : ctx.fillStyle;
      const stops: [number, string][] = typeof style === "string" ? [[0, style]] : style.stops;
      const parsed = stops.map(([, color]) => parse(color));
      const gradient = typeof style === "string" ? [] : [...style.line, ...stops.map(([offset]) => offset)];
      if (!slashes.has(at.group)) slashes.set(at.group, { x: round(at.x), y: round(at.y), paints: [] });
      slashes.get(at.group)!.paints.push({
        kind,
        rotation: round(at.rotation),
        shape: [...shape, ...gradient].map(round),
        alphas: parsed.map((c) => round(c.alpha * ctx.globalAlpha)),
        colors: parsed.map((c) => c.rgb),
        lineWidth: kind === "stroke" ? ctx.lineWidth : 0,
        shadowBlur: ctx.shadowBlur,
        shadowColor: ctx.shadowColor,
      });
    };
    also("fillRect", (...rect: number[]) => paint("fillRect", rect));
    also("fill", () => paint("fill", path));
    also("stroke", () => paint("stroke", path));
  }

  return {
    install,
    /** Forgets everything, ready for the next frame. */
    clear() { slashes.clear(); at = { ...defaults }; stack.length = 0; },
    /** This frame's slashes, oldest first. */
    slashes: () => [...slashes.values()],
  };
}

/** Today's slash, written out: what Low Flash off must keep painting. */
function todaysPaints(age: number): Paint[] {
  const t = age / LIFETIME_MS;
  const alpha = Math.pow(1 - t, 1.4);
  const reach = 288 * Math.min(1, t * 4);
  return [Math.PI / 4, -Math.PI / 4].flatMap((rotation) => {
    const paint = (p: Partial<Paint>): Paint => ({
      kind: "stroke", rotation: round(rotation), shape: [], alphas: [], colors: [],
      lineWidth: 0, shadowBlur: 0, shadowColor: "", ...p,
    });
    const slab = paint({
      kind: "fillRect",
      shape: [-reach, -32, reach * 2, 64, -reach, 0, reach, 0, 0, 0.2, 0.5, 0.8, 1].map(round),
      alphas: [0, alpha * 0.45, alpha * 0.6, alpha * 0.45, 0].map(round),
      colors: ["255,90,130", "255,130,160", "255,150,180", "255,130,160", "255,90,130"],
    });
    const bars = [-22, -7, 7, 22].flatMap((y) => [["255,250,250", 9], ["255,90,130", 3]].map(([color, width]) => paint({
      shape: [-reach, y, reach, y].map(round),
      alphas: [round(alpha)],
      colors: [color as string],
      lineWidth: width as number,
      shadowBlur: 14,
    })));
    return [slab, ...bars];
  });
}

/** The glow colour is irrelevant once the blur is off, so compare it only as the slash's own pink. */
function expectToday(slash: Slash, age: number) {
  const glow = slash.paints.filter((p) => p.shadowBlur > 0).map((p) => parse(p.shadowColor));
  expect(glow).toHaveLength(16);
  for (const g of glow) {
    expect(g.rgb).toBe("255,80,110");
    expect(g.alpha).toBeCloseTo(Math.pow(1 - age / LIFETIME_MS, 1.4), 6);
  }
  expect(slash.paints.map((p) => ({ ...p, shadowColor: "" })), `today's slash at ${age} ms`).toEqual(todaysPaints(age));
}

const strength = (slash: Slash) => Math.max(0, ...slash.paints.flatMap((p) => p.alphas));
/** Where a slash is and what it covers, leaving out how strongly it is painted. */
const footprint = (slash: Slash) => ({ x: slash.x, y: slash.y, shapes: slash.paints.map((p) => [p.kind, p.rotation, p.shape]) });

function expectGentle(slash: Slash, age: number) {
  expect(strength(slash), `strength at ${age} ms`).toBeLessThanOrEqual(0.5);
  // Canvas composites each paint over the preceding one. Check the brightest
  // stripe centre: its slab (0.6a), white bar (a), and pink bar (a) overlap.
  const centerAlpha = [["fillRect", 0.6, 0], ["stroke", 1, 9], ["stroke", 1, 3]]
    .reduce((visible, [kind, opacity, width]) => {
    const source = Math.max(0, ...slash.paints
      .filter((paint) => paint.kind === kind && (kind !== "stroke" || paint.lineWidth === width))
      .map((paint) => kind === "fillRect" ? paint.alphas[2] : paint.alphas[0])) * opacity;
    return visible + source * (1 - visible);
  }, 0);
  expect(centerAlpha, `composited stripe centre at ${age} ms`).toBeLessThanOrEqual(0.5);
  expect(slash.paints.filter((p) => p.shadowBlur !== 0), `glow at ${age} ms`).toEqual([]);
}

type Tile = [column: number, row: number];
const ORB: Tile = [11, 5];
/** The first kitten is the one used to measure reach; the rest stay far to the left. */
const KITTENS: Tile[] = [[2, 5], [1, 2], [1, 7], [3, 1], [3, 8], [13, 2]];

/** Puts kittens and the power-up orb on chosen tiles, and keeps kittens sitting still. */
function arrangeCity() {
  const roll = (tile: number, count: number) => (tile - 1 + 0.5) / count;
  const rolls = (tiles: Tile[]) => tiles.flatMap(([c, r]) => [roll(c, 13), roll(r, 8)]);
  const kittens = [...KITTENS];
  let kittenRolls = 0;
  let pending: number[] = [];
  const orbRolls = rolls([ORB]);
  vi.mocked(Math.random).mockImplementation(() => {
    const stack = new Error().stack ?? "";
    if (stack.includes("spawnKittens")) {
      // Column, row, then wiggle and wander timer for each kitten.
      if (kittenRolls++ % 4 === 0) pending = rolls([kittens.shift()!]);
      return pending.shift() ?? 0.1;
    }
    if (stack.includes("trySpawnPowerUp")) return orbRolls.shift() ?? 0.1;
    return 0.1;
  });
}

async function startGinny(lowFlash: boolean) {
  const canvas = recorder();
  const game = await boot({ [HERO_KEY]: "ginny", [LOW_FLASH_KEY]: String(lowFlash) }, null, canvas.install);
  arrangeCity();
  const tick = () => { canvas.clear(); game.tick(); return canvas.slashes(); };
  game.start();

  // Walk right onto the orb until the first slash lands.
  let walked = 0;
  let first: Slash[] = [];
  game.down("ArrowRight");
  while (!first.length && walked < 150) { first = tick(); walked++; }
  game.up("ArrowRight");
  expect(first, "Ginny picked up the orb and slashed").toHaveLength(1);
  return { game, tick, first };
}

type Keys = (frame: number) => string | null;

/** Every frame from the first slash until the power is over, grouped into its slashes. */
async function wholePower(lowFlash: boolean) {
  const { game, tick, first } = await startGinny(lowFlash);
  // Move between slashes so each one has its own position.
  const keys: Keys = (frame) => {
    const phase = frame % 94;
    return phase >= 10 && phase < 40 ? (Math.floor(frame / 94) % 2 ? "ArrowUp" : "ArrowLeft") : null;
  };
  const slashes: { start: number; frames: Slash[] }[] = [{ start: 0, frames: [first[0]] }];
  let active = [slashes[0]];
  let held: string | null = null;
  for (let frame = 1; frame < 650; frame++) {
    const key = keys(frame);
    if (key !== held) {
      if (held) game.up(held);
      if (key) game.down(key);
      held = key;
    }
    const painted = tick();
    const time = frame * FRAME_MS;
    active = active.filter((s) => time - s.start < LIFETIME_MS);
    if (painted.length > active.length) {
      const next = { start: time, frames: [] };
      slashes.push(next);
      active.push(next);
    }
    expect(painted, `slashes on screen at ${time} ms`).toHaveLength(active.length);
    active.forEach((s, i) => s.frames.push(painted[i]));
  }
  return slashes;
}

const SCHEDULE = [0, 1, 2, 3, 4, 5].map((n) => n * INTERVAL_MS);
const FRAMES_PER_SLASH = Math.ceil(LIFETIME_MS / FRAME_MS);

describe("Ginny's claw slashes, Low Flash off", () => {
  it("paints all six exactly as today, on schedule", async () => {
    const slashes = await wholePower(false);
    expect(slashes.map((s) => s.start)).toEqual(SCHEDULE);
    for (const slash of slashes) {
      expect(slash.frames).toHaveLength(FRAMES_PER_SLASH);
      slash.frames.forEach((painted, i) => expectToday(painted, i * FRAME_MS));
    }
  });
});

describe("Ginny's claw slashes, Low Flash on", () => {
  it("keeps the same six times, positions, sizes and lifetimes", async () => {
    const off = await wholePower(false);
    const on = await wholePower(true);
    expect(on.map((s) => s.start)).toEqual(SCHEDULE);
    expect(new Set(on.map((s) => `${s.frames[0].x},${s.frames[0].y}`)).size).toBeGreaterThan(3);
    expect(on.map((s) => s.frames.map(footprint))).toEqual(off.map((s) => s.frames.map(footprint)));
  });

  it("fades each one in over 300 ms or more, at half strength at most and without glow, then fades it away", async () => {
    const slashes = await wholePower(true);
    expect(slashes).toHaveLength(6);
    for (const { frames } of slashes) {
      frames.forEach((painted, i) => expectGentle(painted, i * FRAME_MS));
      // Every slab and bar, not just the strongest, rises without a jump.
      const layers = frames.map((f) => f.paints.flatMap((p) => p.alphas));
      const curve = frames.map(strength);
      const peak = curve.indexOf(Math.max(...curve));
      expect(curve[0], "starts faint").toBeLessThanOrEqual(0.05);
      expect(peak * FRAME_MS, "time of full strength").toBeGreaterThanOrEqual(288);
      expect(curve[peak], "still clearly visible").toBeGreaterThanOrEqual(0.2);
      expect(curve[Math.floor(150 / FRAME_MS)], "not nearly full halfway through the fade-in").toBeLessThanOrEqual(curve[peak] * 0.9);
      for (let i = 1; i <= Math.floor(300 / FRAME_MS); i++) {
        expect(curve[i], `rising at ${i * FRAME_MS} ms`).toBeGreaterThan(curve[i - 1]);
        layers[i].forEach((alpha, n) => expect(alpha - layers[i - 1][n], `jump at ${i * FRAME_MS} ms`).toBeLessThanOrEqual(0.06));
      }
      // After the peak: today's fade, scaled or capped, down to nothing at the same end.
      let kept = 0;
      for (let i = peak; i < frames.length; i++) {
        const today = Math.pow(1 - (i * FRAME_MS) / LIFETIME_MS, 1.4);
        expect(curve[i], `fading at ${i * FRAME_MS} ms`).toBeLessThanOrEqual(i === peak ? curve[peak] : curve[i - 1]);
        expect(curve[i]).toBeLessThanOrEqual(today + 1e-6);
        expect(curve[i]).toBeGreaterThan(0);
        // Rounding in the recorded alphas needs the small allowance.
        expect(curve[i] / today, `share of today's strength at ${i * FRAME_MS} ms`).toBeGreaterThanOrEqual(Math.max(0.25, kept - 1e-3));
        kept = curve[i] / today;
      }
      expect(curve.at(-1)).toBeLessThan(0.02);
    }
  });
});

describe("toggling Low Flash with F during Ginny's power", () => {
  it.each([48, 640])("changes a slash already on screen at %i ms in the very next frame, both ways", async (age) => {
    const { game, tick, first } = await startGinny(false);
    let painted = first;
    let now = 0;
    const advance = () => { painted = tick(); now += FRAME_MS; };
    while (now < age) advance();
    expectToday(painted[0], now);
    const before = painted[0];

    game.down("f");
    advance();
    game.up("f");
    expect(painted).toHaveLength(1);
    expect({ x: painted[0].x, y: painted[0].y }).toEqual({ x: before.x, y: before.y });
    expectGentle(painted[0], now);
    for (let i = 0; i < 20; i++) {
      advance();
      expectGentle(painted[0], now);
    }
    expect(strength(painted[0]), "still visible after the switch").toBeGreaterThan(0);

    game.down("f");
    advance();
    game.up("f");
    expectToday(painted[0], now);

    // And on again: the next slash of the same power follows the setting too.
    game.down("f");
    advance();
    game.up("f");
    expectGentle(painted[0], now);
    while (now < INTERVAL_MS) advance();
    expect(painted).toHaveLength(2);
    expectGentle(painted[1], 0);
    expect(strength(painted[1])).toBeLessThanOrEqual(0.05);
  });
});

describe("kitten rescue reach", () => {
  // Ginny's reach (288) plus a kitten's radius (22). She walks back from the orb
  // and comes to rest, 32 px above the kitten, before the second slash. Each
  // frame a key is held during her power moves her 4.25 px in total.
  const REACH = 310;
  const kitten = { x: 2 * 64 + 32, y: 5 * 64 + 32 };

  it.each([false, true].flatMap((lowFlash) => [
    { lowFlash, frames: 64, x: 465.55, rescued: true },
    { lowFlash, frames: 63, x: 469.8, rescued: false },
  ]))("Low Flash $lowFlash: from x=$x, rescued $rescued", async ({ lowFlash, frames, x, rescued }) => {
    const { game, tick } = await startGinny(lowFlash);
    game.down("ArrowLeft");
    for (let i = 0; i < frames; i++) tick();
    game.up("ArrowLeft");
    const counted = () => Number(/^Rescued: (\d+) ·/.exec(game.kittenCounts())?.[1]);
    let painted = tick();
    const before = counted();
    expect(before).not.toBeNaN();
    for (let i = 0; painted.length < 2 && i < 100; i++) painted = tick();
    expect(painted).toHaveLength(2);

    const origin = painted[1];
    expect(origin.x).toBeCloseTo(x, 1);
    const distance = Math.hypot(kitten.x - origin.x, kitten.y - origin.y);
    expect(distance < REACH).toBe(rescued);
    expect(Math.abs(distance - REACH)).toBeLessThan(3);
    expect(counted() - before).toBe(rescued ? 1 : 0);
  });
});
