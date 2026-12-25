// The "New best score!" header message, played through the real game with keys.
// Only Luna's moonlight is widened, as in ./realGame. The game is deterministic
// there, so runs that differ only in what is stored make the same score awards.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame, SCOREBOARD_KEY } from "./realGame";

const BEST = "New best score!";
const NEVER = 1_000_000;
/** Stickers already earned, so that they do not take a turn in the header. */
const QUIET = { "goodcat.sticker.01": "yes", "goodcat.sticker.02": "yes" };
const STICKER = "New sticker";
const TIMEOUT = 180_000;

afterEach(restoreGame);

type Entry = { name: string; score: number; date: string };
const entry = (score: number, name = "OLD"): Entry => ({ name, score, date: "2026-01-02" });
const board = (p1: number[], p2: number[] = []) => ({
  [SCOREBOARD_KEY]: JSON.stringify({ p1: p1.map((s) => entry(s)), p2: p2.map((s) => entry(s)) }),
});

type Game = Awaited<ReturnType<typeof boot>>;
type Frame = { score: number; title: string };

async function play(saved: Record<string, string>, players: 1 | 2 = 1) {
  const game = await boot({ [HERO_KEY]: "luna", ...saved });
  const title = () => String(document.getElementById("title")!.textContent);
  for (const key of players === 1 ? ["1", "Enter", "Enter"] : ["2", "Enter", "Enter", "Enter"]) game.press(key);
  const score = () => Number(game.header().replace(/,/g, ""));
  const frames: Frame[] = [];
  const record = () => { frames.push({ score: score(), title: title() }); };
  return {
    game, frames, score, title,
    /** Lets the bot play, noting the header after every frame. */
    until(done: () => boolean) {
      game.finishRun(() => { record(); return done(); });
    },
    /** Lets every queued header message have its turn. */
    idle(count = 1000) {
      for (let i = 0; i < count; i++) { game.tick(); record(); }
    },
  };
}

/** Plays all the way to the score screen. */
async function fullRun(saved: Record<string, string>) {
  const run = await play(saved);
  run.until(run.game.onScoreScreen);
  run.idle();
  return run;
}

/** Each distinct score the header showed, in order, without the starting 0. */
const awards = (frames: Frame[]) => [...new Set(frames.map((f) => f.score))].filter((s) => s > 0);
/** How many separate times the message came up. */
const appearances = (frames: Frame[]) => frames.filter((f, i) => f.title === BEST && frames[i - 1]?.title !== BEST).length;
const framesShowing = (frames: Frame[]) => frames.filter((f) => f.title === BEST).length;

/** The score values this seeded run makes, taken with a record nobody can beat. */
async function scoreSteps() {
  const run = await fullRun({ ...QUIET, ...board([NEVER], [NEVER]) });
  const steps = awards(run.frames);
  expect(steps.length, "the run scores several times").toBeGreaterThan(5);
  expect(appearances(run.frames)).toBe(0);
  restoreGame();
  return steps;
}

describe("New best score! in a one-player game", () => {
  it("stays away below and at the record, and appears with the first score above it", async () => {
    const steps = await scoreSteps();
    const top = steps[2];
    // Only the first entry is the top score: the list is stored highest first.
    const run = await fullRun({ ...QUIET, ...board([top, steps[0]]) });

    expect(awards(run.frames), "score awards are unchanged").toEqual(steps);
    expect(run.frames.some((f) => f.score === top), "the run sits on the record").toBe(true);
    const first = run.frames.findIndex((f) => f.title === BEST);
    expect(first, "the message appears").toBeGreaterThanOrEqual(0);
    expect(first).toBe(run.frames.findIndex((f) => f.score > top));
  }, TIMEOUT);

  it("comes up once, however many more kittens and levels score", async () => {
    const steps = await scoreSteps();
    // Only the very last award beats this record: one announcement's length.
    const once = await fullRun({ ...QUIET, ...board([steps.at(-2)!]) });
    const length = framesShowing(once.frames);
    expect(appearances(once.frames)).toBe(1);
    restoreGame();

    // Every award beats this one. A second copy queued behind the first would
    // look like one longer message, so the time on screen is compared too.
    const many = await fullRun({ ...QUIET, ...board([1]) });
    expect(many.game.onScoreScreen(), "all levels were played").toBe(true);
    expect(awards(many.frames)).toEqual(steps);
    expect(appearances(many.frames)).toBe(1);
    // One frame either way is the 16ms clock against the message's end.
    expect(Math.abs(framesShowing(many.frames) - length)).toBeLessThanOrEqual(1);
  }, TIMEOUT);

  it("waits for the message already in the header, then takes its turn", async () => {
    // No sticker saved: the first rescue puts one in the header as it scores.
    const run = await play(board([1]));
    run.until(() => run.score() > 0);
    run.idle();

    const scored = run.frames.findIndex((f) => f.score > 1);
    const best = run.frames.findIndex((f) => f.title === BEST);
    expect(run.frames[scored].title).toContain(STICKER);
    expect(best).toBeGreaterThan(scored);
    expect(run.frames[best - 1].title, "it follows straight after the sticker").toContain(STICKER);
    // The sticker keeps its full four seconds, at 16ms a frame.
    const shown = run.frames.findIndex((f) => f.title.includes(STICKER));
    expect(Math.abs(best - shown - 4000 / 16)).toBeLessThanOrEqual(1);
    expect(appearances(run.frames)).toBe(1);
  }, TIMEOUT);

  it("is allowed again in the next game", async () => {
    const run = await play({ ...QUIET, ...board([1]) });
    run.until(() => run.score() > 0);
    run.idle();
    expect(appearances(run.frames)).toBe(1);

    for (const key of ["Escape", "Enter", "Enter"]) run.game.press(key);
    expect(run.score()).toBe(0);
    const from = run.frames.length;
    run.until(() => run.score() > 0);
    run.idle();
    expect(appearances(run.frames.slice(from))).toBe(1);
  }, TIMEOUT);

  it.each<[string, Record<string, string>]>([
    ["nothing is stored", {}],
    ["both lists are empty", board([])],
    ["only the two-player list has scores", board([], [1])],
  ])("never appears when %s", async (_name, saved) => {
    const run = await fullRun({ ...QUIET, ...saved });
    expect(run.score()).toBeGreaterThan(1);
    expect(appearances(run.frames)).toBe(0);
  }, TIMEOUT);

  it("does not appear when only the two-player record is beaten", async () => {
    const run = await fullRun({ ...QUIET, ...board([NEVER], [1]) });
    expect(appearances(run.frames)).toBe(0);
  }, TIMEOUT);
});

describe("New best score! in a two-player game", () => {
  async function scoreOnce(saved: Record<string, string>) {
    const run = await play({ ...QUIET, ...saved }, 2);
    run.until(() => run.score() > 0);
    run.idle();
    return run;
  }

  it("appears when the two-player record is beaten, whatever the one-player list holds", async () => {
    const run = await scoreOnce(board([NEVER], [1]));
    expect(appearances(run.frames)).toBe(1);
  }, TIMEOUT);

  it.each<[string, Record<string, string>]>([
    ["only the one-player record is beaten", board([1], [NEVER])],
    ["the two-player list is empty", board([1], [])],
  ])("does not appear when %s", async (_name, saved) => {
    const run = await scoreOnce(saved);
    expect(run.score()).toBeGreaterThan(1);
    expect(appearances(run.frames)).toBe(0);
  }, TIMEOUT);
});

describe("the score screen and saved scores", () => {
  it.each<[string, (final: number) => number, boolean]>([
    ["above", (final) => final - 1, true],
    ["level with", (final) => final, false],
  ])("ending %s the record keeps the notice and the descending order", async (_name, topFor, isHigh) => {
    const final = (await scoreSteps()).at(-1)!;
    const top = topFor(final);
    const run = await fullRun({ ...QUIET, ...board([top, 1], [5]) });

    expect(run.score()).toBe(final);
    expect(run.game.shows(`Final score: ${run.game.header()}`)).toBe(true);
    expect(run.game.shows("NEW HIGH SCORE!")).toBe(isHigh);
    expect(appearances(run.frames)).toBe(isHigh ? 1 : 0);

    run.game.press("Enter");
    const saved = JSON.parse(run.game.board()!) as { p1: Entry[]; p2: Entry[] };
    expect(saved.p1.map((e) => e.score)).toEqual([final, top, 1].sort((a, b) => b - a));
    expect(saved.p2).toEqual([entry(5)]);
  }, TIMEOUT);
});
