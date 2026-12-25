// Plays the real game and presses R, T, P, C, Enter and Escape around the
// level-cleared message, with and without the window losing focus.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

afterEach(restoreGame);

const CLEARED = "Level 1 cleared!";
const LEVEL_2 = "Level 2 of 7 🌙";
const PAUSE_HINT = "P: resume   C: countdown   R: restart   T: title";
const RESTART = "Restart? Enter: yes   Escape: cancel";
const TO_TITLE = "Return to title? Enter: yes   Escape: cancel";
/** Frames are 16 ms; 200 of them outlast the 2500 ms intermission. */
const PAST_DEADLINE = 200;

type Listener = (event: unknown) => void;
type Point = { x: number; y: number };

/** The real game, plus its window listeners and each frame's drawing. */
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
  const shows = (text: string) => texts.includes(text);

  /** A hero is drawn at its position and then moved only by its little bob. */
  const hero = (): Point => {
    const at = points.findLastIndex((p, i) => points[i + 1]?.x === 0 && Math.abs(points[i + 1].y) <= 2 && p.x > 0);
    expect(at, "a hero is drawn").toBeGreaterThanOrEqual(0);
    return points[at];
  };

  game.start();
  tick();
  return { game, tick, ticks, down, up, press, blur, shows, hero, points: () => points };
}

type Run = Awaited<ReturnType<typeof startRun>>;

/** A run at the first frames of the level 1 message, with the score it has there. */
async function atIntermission() {
  const run = await startRun();
  run.game.finishRun(() => run.game.shows(CLEARED));
  run.tick();
  expect(run.shows(CLEARED)).toBe(true);
  const score = run.game.header();
  expect(score).not.toBe("0");
  return { ...run, score };
}

type Intermission = Awaited<ReturnType<typeof atIntermission>>;

function expectNoConfirmation(run: Run) {
  expect(run.shows(RESTART)).toBe(false);
  expect(run.shows(TO_TITLE)).toBe(false);
}

/** The message stays up, with the score intact, until well into its 2500 ms. */
function expectMessageStays(run: Intermission, frames: number) {
  for (let i = 0; i < frames; i++) {
    run.tick();
    expect(run.shows(CLEARED)).toBe(true);
    expect(run.game.header()).toBe(run.score);
    expectNoConfirmation(run);
  }
}

/** Holds a direction and checks that the hero travels. */
function expectPlayable(run: Run) {
  run.tick();
  expect(run.shows("PAUSED")).toBe(false);
  const from = run.hero().x;
  const key = from < 480 ? "ArrowRight" : "ArrowLeft";
  run.down(key);
  run.ticks(20);
  run.up(key);
  expect(Math.abs(run.hero().x - from)).toBeGreaterThan(20);
}

function expectPlayingLevel2(run: Intermission) {
  run.ticks(PAST_DEADLINE);
  expect(run.shows(LEVEL_2)).toBe(true);
  expect(run.shows(CLEARED)).toBe(false);
  expect(run.game.header()).toBe(run.score);
  expectNoConfirmation(run);
  expectPlayable(run);
}

/** Level 2 waits on the usual pause screen, and Enter has nothing to confirm. */
function expectPausedOnLevel2(run: Intermission) {
  run.ticks(PAST_DEADLINE);
  const check = () => {
    expect(run.shows(LEVEL_2)).toBe(true);
    expect(run.shows("PAUSED")).toBe(true);
    expect(run.shows(PAUSE_HINT)).toBe(true);
    expect(run.game.header()).toBe(run.score);
    expectNoConfirmation(run);
  };
  check();
  const scene = run.points();
  run.down("ArrowRight");
  run.ticks(20);
  run.up("ArrowRight");
  check();
  expect(run.points()).toEqual(scene);
  run.press("Enter");
  check();
  run.press("p");
  expectPlayable(run);
}

describe.each(["r", "R", "t", "T"])("%s during the level-cleared message", (key) => {
  it("is ignored, and level 2 starts playing", async () => {
    const run = await atIntermission();
    run.press(key);
    expectMessageStays(run, 100);
    expectPlayingLevel2(run);
  });

  it("is ignored when Enter follows", async () => {
    const run = await atIntermission();
    run.press(key);
    run.press("Enter");
    expectMessageStays(run, 100);
    expectPlayingLevel2(run);
  });

  it("does not affect the paused start when focus is lost afterwards", async () => {
    const run = await atIntermission();
    run.press(key);
    run.blur();
    expectPausedOnLevel2(run);
  });

  it("does not affect the paused start when focus was already lost", async () => {
    const run = await atIntermission();
    run.blur();
    run.press(key);
    expectMessageStays(run, 100);
    expectPausedOnLevel2(run);
  });

  it("leaves Enter with nothing to confirm after focus loss", async () => {
    const run = await atIntermission();
    run.blur();
    run.press(key);
    run.press("Enter");
    expectMessageStays(run, 100);
    expectPausedOnLevel2(run);
  });
});

describe.each(["p", "c"])("%s during the level-cleared message", (key) => {
  it("changes nothing with focus kept", async () => {
    const run = await atIntermission();
    run.press(key);
    expectMessageStays(run, 100);
    expectPlayingLevel2(run);
  });

  it("neither resumes nor counts down after focus loss", async () => {
    const run = await atIntermission();
    run.blur();
    run.press(key);
    expectMessageStays(run, 100);
    expectPausedOnLevel2(run);
  });
});

describe("Escape during the level-cleared message", () => {
  it.each([
    ["with focus kept", []],
    ["after focus loss", ["blur"]],
    ["after focus loss and R", ["blur", "r"]],
    ["after focus loss and T", ["blur", "t"]],
  ] as [string, string[]][])("returns to the title and a new game is not paused, %s", async (_name, before) => {
    const run = await atIntermission();
    for (const step of before) step === "blur" ? run.blur() : run.press(step);
    run.press("Escape");
    expect(run.game.onTitle()).toBe(true);
    expectNoConfirmation(run);
    run.game.start();
    run.ticks(PAST_DEADLINE);
    expect(run.shows("Level 1 of 7 ☀️")).toBe(true);
    expectNoConfirmation(run);
    expectPlayable(run);
  });
});

describe("keys during an active level", () => {
  it.each(["r", "t"])("%s does nothing while the game is not paused", async (key) => {
    const run = await startRun();
    run.press(key);
    expectNoConfirmation(run);
    expectPlayable(run);
  });

  it.each([["r", RESTART], ["t", TO_TITLE]])("%s asks for confirmation while paused, and Escape cancels", async (key, prompt) => {
    const run = await startRun();
    run.press("p");
    run.press(key);
    expect(run.shows(prompt)).toBe(true);
    run.press("Escape");
    expect(run.shows(PAUSE_HINT)).toBe(true);
    expectNoConfirmation(run);
  });

  it("P pauses and resumes", async () => {
    const run = await startRun();
    run.press("p");
    expect(run.shows("PAUSED")).toBe(true);
    expect(run.shows(PAUSE_HINT)).toBe(true);
    run.press("p");
    expectPlayable(run);
  });

  it("C does nothing while the game is not paused", async () => {
    const run = await startRun();
    run.press("c");
    expectPlayable(run);
  });

  it("C counts down from the pause screen, then play goes on", async () => {
    const run = await startRun();
    run.press("p");
    run.press("c");
    const digits: string[] = [];
    for (let i = 0; i < 250; i++) {
      run.tick();
      const digit = ["3", "2", "1"].find((d) => run.shows(d));
      if (!digit) break;
      if (digits.at(-1) !== digit) digits.push(digit);
    }
    expect(digits).toEqual(["3", "2", "1"]);
    expectPlayable(run);
  });
});
