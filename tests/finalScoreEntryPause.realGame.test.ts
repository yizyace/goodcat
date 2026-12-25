// Pausing, or losing window focus, while a completed seven-level run waits for its
// delayed score screen, played through the real game. ./realGame boots and drives
// the page; this file only adds a tab title and keeps hold of the blur listeners.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

/** The harness's frame clock. */
const FRAME_MS = 16;
/** How long a finished run stays on screen before score entry. */
const DELAY_MS = 1800;
/** Frames from the completion banner to the frame that first draws score entry. */
const DELAY_FRAMES = Math.ceil(DELAY_MS / FRAME_MS);
const TITLE = "Super Kitties";
const PAUSED_TITLE = `Paused — ${TITLE}`;
const TIMEOUT = 180_000;

afterEach(restoreGame);

/** Boots ./realGame's page, plus the two things it does not expose. */
async function bootPage() {
  const blurListeners: ((event: unknown) => void)[] = [];
  const stubGlobal = vi.stubGlobal.bind(vi);
  vi.spyOn(vi, "stubGlobal").mockImplementation((name, value: any) => {
    if (name === "document") value.title = TITLE;
    if (name === "window") {
      const add = value.addEventListener;
      value.addEventListener = (type: string, fn: (event: unknown) => void) => {
        if (type === "blur") blurListeners.push(fn);
        add(type, fn);
      };
    }
    return stubGlobal(name, value);
  });
  const game = await boot({ [HERO_KEY]: "luna" });
  return {
    ...game,
    title: (): string => document.title,
    blur() {
      expect(blurListeners.length).toBeGreaterThan(0);
      blurListeners.forEach((fn) => fn({}));
    },
  };
}

type Page = Awaited<ReturnType<typeof bootPage>>;

/** Plays all seven levels and stops on the first frame of the last completion banner. */
async function playToFinalBanner() {
  const game = await bootPage();
  game.start();
  game.finishRun(() =>
    game.shows("Level 7 of 7") && (game.shows("All saved +") || game.shows("All kitties saved!")));
  expect(game.onScoreScreen()).toBe(false);
  expect(game.title()).toBe(TITLE);
  return game;
}

/** Ticks out what is left of the delay, checking score entry opens neither early nor late. */
function expectScoreScreenOnSchedule(game: Page, framesSpent: number) {
  let frames = framesSpent;
  while (!game.onScoreScreen() && frames <= DELAY_FRAMES + 1) {
    game.tick();
    frames++;
  }
  expect(game.onScoreScreen(), "score entry opened").toBe(true);
  expect(Math.abs(frames - DELAY_FRAMES), `opened after ${frames} frames`).toBeLessThanOrEqual(1);
}

/** From a freshly opened score screen: enter initials, save once, and start again. */
function expectWorkingScoreEntryAndUnpausedNextGame(game: Page) {
  const final = game.header();
  expect(final).not.toBe("0");
  expect(game.shows("PAUSED")).toBe(false);
  expect(game.title()).toBe(TITLE);
  expect(game.board()).toBeUndefined();

  // No extra key first: the very first presses must reach the initials.
  game.press("ArrowDown");
  expect(game.initials()).toBe("BAA");
  game.press("ArrowRight");
  game.press("ArrowDown");
  expect(game.initials()).toBe("BBA");
  game.press("Enter");

  const saved = game.board();
  expect(saved, "Enter saved the score").toBeDefined();
  const board = JSON.parse(saved!) as { p1: unknown[]; p2: unknown[] };
  expect(board.p1).toHaveLength(1);
  expect(board.p1).toMatchObject([{ name: "BBA", score: Number(final.replace(/,/g, "")) }]);
  expect(board.p2).toEqual([]);

  // A second Enter leaves for the title without saving again.
  game.press("Enter");
  expect(game.onTitle()).toBe(true);
  expect(game.board()).toBe(saved);

  game.start();
  expect(game.shows("Level 1 of 7")).toBe(true);
  expect(game.shows("PAUSED"), "the next game is not paused").toBe(false);
  expect(game.title()).toBe(TITLE);
  // The hero answers the arrows: walking the city scores again.
  game.earnPoints();
  expect(game.board()).toBe(saved);
}

const pauseDuringDelay: [string, (game: Page) => number][] = [
  ["P is pressed", (game) => { game.press("p"); return 2; }],
  ["the window loses focus", (game) => { game.blur(); game.tick(); return 1; }],
];

describe("pausing while the final score screen is pending", () => {
  it.each(pauseDuringDelay)("opens an unpaused, working score screen on time when %s", async (_name, pause) => {
    const game = await playToFinalBanner();
    const frames = pause(game);
    expect(game.shows("PAUSED"), "the pause took hold").toBe(true);
    expect(game.title()).toBe(PAUSED_TITLE);

    expectScoreScreenOnSchedule(game, frames);
    expectWorkingScoreEntryAndUnpausedNextGame(game);
  }, TIMEOUT);

  it("keeps the schedule and controls when P resumes before the screen opens", async () => {
    const game = await playToFinalBanner();
    game.press("p");
    expect(game.title()).toBe(PAUSED_TITLE);
    game.press("p");
    expect(game.shows("PAUSED")).toBe(false);
    expect(game.title()).toBe(TITLE);

    expectScoreScreenOnSchedule(game, 4);
    expectWorkingScoreEntryAndUnpausedNextGame(game);
  }, TIMEOUT);
});
