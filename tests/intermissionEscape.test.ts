// Plays the real game to the first intermission and leaves it with Escape.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame, SCOREBOARD_KEY } from "./realGame";

afterEach(restoreGame);

const CLEARED = "Level 1 cleared!";
const SAVED_BOARD = JSON.stringify({ p1: [{ name: "ZED", score: 123, date: "2026-01-01" }], p2: [] });
/** Frames are 16 ms; 200 of them outlast the 2500 ms intermission. */
const PAST_DEADLINE = 200;

async function atIntermission(initial: Record<string, string> = {}) {
  const game = await boot({ [HERO_KEY]: "luna", "goodcat.soundMuted": "false", ...initial });
  game.press("1");
  // Let the menu song load on the picker, as it would before a real run.
  await vi.dynamicImportSettled();
  game.press("Enter");
  game.press("Enter");
  game.finishRun(() => game.shows(CLEARED));
  return game;
}

type Game = Awaited<ReturnType<typeof boot>>;

function eachFrame(game: Game, frames: number, check: () => void) {
  for (let i = 0; i < frames; i++) {
    game.tick();
    check();
  }
}

function expectTitle(game: Game) {
  expect(game.onTitle()).toBe(true);
  expect(game.shows(CLEARED)).toBe(false);
  expect(game.shows("Level 2")).toBe(false);
}

function expectFirstLevel(game: Game) {
  expect(game.shows("Level 1 of 7 ☀️")).toBe(true);
  expect(game.shows("Level 2")).toBe(false);
  expect(game.shows(CLEARED)).toBe(false);
  expect(game.onTitle()).toBe(false);
}

describe("Escape during the level 1 intermission", () => {
  it("returns to the title at once", async () => {
    const game = await atIntermission();
    game.press("Escape");
    expectTitle(game);
  }, 60_000);

  it("stays on the title after the old deadline", async () => {
    const game = await atIntermission();
    game.press("Escape");
    eachFrame(game, PAST_DEADLINE, () => expectTitle(game));
  }, 60_000);

  it("leaves a new game alone when the old deadline passes", async () => {
    const game = await atIntermission();
    game.press("Escape");
    game.start();
    expectFirstLevel(game);
    expect(game.header()).toBe("0");
    eachFrame(game, PAST_DEADLINE, () => expectFirstLevel(game));
    expect(game.header()).toBe("0");
  }, 60_000);

  it("leaves hero selection alone when the old deadline passes", async () => {
    const game = await atIntermission();
    game.press("Escape");
    game.press("Enter");
    eachFrame(game, PAST_DEADLINE, () => {
      expect(game.shows("Level ")).toBe(false);
      expect(game.onTitle()).toBe(false);
    });
    game.press("Enter");
    expectFirstLevel(game);
  }, 60_000);

  it("resumes the looping menu theme on the same element", async () => {
    const game = await atIntermission();
    expect(game.themes()).toHaveLength(1);
    const [theme] = game.themes();
    expect(theme.paused).toBe(true);
    game.press("Escape");
    await vi.dynamicImportSettled();
    expect(game.themes()).toEqual([theme]);
    expect(theme.paused).toBe(false);
    expect(theme.loop).toBe(true);
  }, 60_000);

  it("does not save the abandoned run's score", async () => {
    const game = await atIntermission({ [SCOREBOARD_KEY]: SAVED_BOARD });
    expect(game.header()).not.toBe("0");
    game.press("Escape");
    expectTitle(game);
    eachFrame(game, PAST_DEADLINE, () => expect(game.onScoreScreen()).toBe(false));
    expect(game.board()).toBe(SAVED_BOARD);
  }, 60_000);
});

describe("the level 1 intermission without Escape", () => {
  it("lasts its 2500 ms and then starts level 2", async () => {
    const game = await atIntermission();
    // 150 frames are 2400 ms.
    eachFrame(game, 150, () => expect(game.shows(CLEARED)).toBe(true));
    eachFrame(game, 10, () => {});
    expect(game.shows(CLEARED)).toBe(false);
    expect(game.shows("Level 2 of 7 🌙")).toBe(true);
    expect(game.onTitle()).toBe(false);
  }, 60_000);
});
