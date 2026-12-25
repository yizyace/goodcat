// Plays the real game and takes the window's focus away, during a level and
// during the level-cleared message that leads into the next one.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

afterEach(restoreGame);

/** Frames are 16 ms; 200 of them outlast the 2500 ms intermission. */
const PAST_DEADLINE = 200;

type Listener = (event: unknown) => void;
type Point = { x: number; y: number };

/** The real game, plus the window listeners it registered and each frame's drawing. */
async function startRun() {
  const listeners: Record<string, Listener[]> = {};
  const stubGlobal = vi.stubGlobal.bind(vi);
  const spy = vi.spyOn(vi, "stubGlobal").mockImplementation((name, value: any) => {
    if (name === "window") {
      const add = value.addEventListener;
      value.addEventListener = (type: string, fn: Listener) => {
        (listeners[type] ??= []).push(fn);
        add(type, fn);
      };
    }
    return stubGlobal(name, value);
  });
  const game = await boot({ [HERO_KEY]: "luna" });
  spy.mockRestore();

  let texts: string[] = [];
  let points: Point[] = [];
  const context = (document.getElementById("game") as HTMLCanvasElement).getContext("2d")!;
  const fillText = context.fillText.bind(context);
  const translate = context.translate.bind(context);
  context.fillText = (text: string, x: number, y: number) => { texts.push(text); fillText(text, x, y); };
  context.translate = (x: number, y: number) => { points.push({ x, y }); translate(x, y); };
  const tick = () => { texts = []; points = []; game.tick(); };
  const ticks = (frames: number) => { for (let i = 0; i < frames; i++) tick(); };

  const send = (type: string, key?: string) => {
    expect(listeners[type], `the game listens for ${type}`).toBeDefined();
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    listeners[type].forEach((fn) => fn(event));
  };
  const down = (key: string) => send("keydown", key);
  const up = (key: string) => send("keyup", key);
  const press = (key: string) => { down(key); tick(); up(key); tick(); };
  const blur = () => { send("blur"); tick(); };

  /** A hero is drawn at its position and then moved only by its little bob. */
  const hero = (): Point => {
    const at = points.findLastIndex((p, i) => points[i + 1]?.x === 0 && Math.abs(points[i + 1].y) <= 2 && p.x > 0);
    expect(at, "a hero is drawn").toBeGreaterThanOrEqual(0);
    return points[at];
  };
  const onLevel = (level: number) => texts.some((t) => t.startsWith(`Level ${level} of 7`));
  const cleared = (level: number) => texts.includes(`Level ${level} cleared!`);
  const paused = () => texts.includes("PAUSED");
  /** Plays up to the first frame of the level-cleared message. */
  const clearLevel = (level: number) => game.finishRun(() => game.shows(`Level ${level} cleared!`));

  game.start();
  tick();
  return { game, tick, ticks, down, up, press, blur, hero, onLevel, cleared, paused, clearLevel, frame: () => ({ texts, points }) };
}

type Run = Awaited<ReturnType<typeof startRun>>;

/** Level 2, reached with the window unfocused during the level 1 message. */
async function arriveUnfocused() {
  const run = await startRun();
  run.clearLevel(1);
  run.blur();
  run.ticks(PAST_DEADLINE);
  return run;
}

function expectPausedOnLevel2(run: Run) {
  expect(run.onLevel(2)).toBe(true);
  expect(run.cleared(1)).toBe(false);
  expect(run.paused()).toBe(true);
  expect(run.frame().texts).toContain("P: resume   C: countdown   R: restart   T: title");
}

/** Holds a direction and checks that the hero travels. */
function expectPlayable(run: Run) {
  expect(run.paused()).toBe(false);
  run.tick();
  const from = run.hero().x;
  const key = from < 480 ? "ArrowRight" : "ArrowLeft";
  run.down(key);
  run.ticks(20);
  run.up(key);
  expect(Math.abs(run.hero().x - from)).toBeGreaterThan(20);
}

/** C counts 3, 2, 1 with the hero held still, then play goes on. */
function expectCountdownThenPlay(run: Run) {
  run.tick();
  const from = run.hero().x;
  run.press("c");
  const digits: string[] = [];
  run.down("ArrowRight");
  for (let i = 0; i < 250; i++) {
    run.tick();
    const digit = run.frame().texts.find((t) => /^[123]$/.test(t));
    if (!digit) break;
    expect(Math.abs(run.hero().x - from)).toBeLessThan(1);
    if (digits.at(-1) !== digit) digits.push(digit);
  }
  run.up("ArrowRight");
  expect(digits).toEqual(["3", "2", "1"]);
  expectPlayable(run);
}

describe("focus loss during a level", () => {
  it("pauses at once, drops held keys, and stays paused until P", async () => {
    const run = await startRun();
    run.down("ArrowRight");
    run.ticks(10);
    run.blur();
    expect(run.paused()).toBe(true);
    const from = run.hero().x;
    run.ticks(PAST_DEADLINE);
    expect(run.paused()).toBe(true);
    expect(run.hero().x).toBeCloseTo(from);

    run.press("p");
    expect(run.paused()).toBe(false);
    // The key was never released, and must no longer move the hero.
    run.ticks(30);
    const settled = run.hero().x;
    run.ticks(30);
    expect(run.hero().x).toBeCloseTo(settled);
  }, 60_000);

  it("starts the countdown with C", async () => {
    const run = await startRun();
    run.blur();
    expect(run.paused()).toBe(true);
    expectCountdownThenPlay(run);
  }, 60_000);
});

describe("focus loss during the level-cleared message", () => {
  it("starts the next level paused, with nothing moving", async () => {
    const run = await arriveUnfocused();
    expectPausedOnLevel2(run);
    const score = run.game.header();
    const scene = run.frame().points;
    run.down("ArrowRight");
    for (let i = 0; i < PAST_DEADLINE; i++) {
      run.tick();
      expectPausedOnLevel2(run);
      expect(run.frame().points).toEqual(scene);
      expect(run.game.header()).toBe(score);
    }
  }, 60_000);

  it("takes no points off the kittens while paused", async () => {
    /** The score at the first rescue of level 2, after waiting on the pause screen. */
    async function firstRescueAfter(pausedFrames: number) {
      const run = await arriveUnfocused();
      expectPausedOnLevel2(run);
      const before = run.game.header();
      run.ticks(pausedFrames);
      run.press("p");
      run.game.finishRun(() => run.game.header() !== before);
      return Number(run.game.header()) - Number(before);
    }
    const prompt = await firstRescueAfter(0);
    restoreGame();
    // 1900 frames are about 30 seconds.
    expect(await firstRescueAfter(1900)).toBe(prompt);
  }, 120_000);

  it("resumes with P", async () => {
    const run = await arriveUnfocused();
    expectPausedOnLevel2(run);
    run.press("p");
    expectPlayable(run);
  }, 60_000);

  it("starts the countdown with C", async () => {
    const run = await arriveUnfocused();
    expectPausedOnLevel2(run);
    expectCountdownThenPlay(run);
  }, 60_000);

  it("lets the level after that start by itself when focus stays", async () => {
    const run = await arriveUnfocused();
    expectPausedOnLevel2(run);
    run.press("p");
    run.clearLevel(2);
    run.ticks(PAST_DEADLINE);
    expect(run.onLevel(3)).toBe(true);
    expectPlayable(run);
  }, 60_000);

  it("does not pause a new game after Escape abandons the run", async () => {
    const run = await startRun();
    run.clearLevel(1);
    run.blur();
    run.press("Escape");
    run.game.start();
    run.ticks(PAST_DEADLINE);
    expect(run.onLevel(1)).toBe(true);
    expectPlayable(run);
  }, 60_000);
});

describe("the level-cleared message with focus kept", () => {
  it("leads into a playable next level", async () => {
    const run = await startRun();
    run.clearLevel(1);
    run.ticks(PAST_DEADLINE);
    expect(run.onLevel(2)).toBe(true);
    expectPlayable(run);
  }, 60_000);

  it("does so after a level that was paused by focus loss and resumed", async () => {
    const run = await startRun();
    run.blur();
    run.press("p");
    run.clearLevel(1);
    run.ticks(PAST_DEADLINE);
    expect(run.onLevel(2)).toBe(true);
    expectPlayable(run);
  }, 60_000);
});
