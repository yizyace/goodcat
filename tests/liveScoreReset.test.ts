// The header score on the way back to the title screen, played through the real
// game with keys. Only Luna's moonlight is widened, so that a run can reach the
// score screen in a test.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame, SCOREBOARD_KEY } from "./realGame";

const SAVED_BOARD = JSON.stringify({ p1: [{ name: "OLD", score: 777, date: "2026-01-02" }], p2: [] });

afterEach(restoreGame);

type Game = Awaited<ReturnType<typeof boot>>;

function expectZeroOnTitleAndSelection(game: Game) {
  expect(game.onTitle(), "on the title screen").toBe(true);
  expect(game.header(), "header on the title screen").toBe("0");
  game.press("Enter");
  expect(game.onTitle(), "left the title screen").toBe(false);
  expect(game.header(), "header on hero selection").toBe("0");
}

describe("returning to the title from a run", () => {
  it.each<[string, string[]]>([
    ["Escape during gameplay", ["Escape"]],
    ["a confirmed T from the pause menu", ["p", "t", "Enter"]],
  ])("shows 0 after %s and keeps the saved scores", async (_name, keys) => {
    const game = await boot({ [SCOREBOARD_KEY]: SAVED_BOARD });
    game.start();
    game.earnPoints();
    for (const key of keys) game.press(key);
    expectZeroOnTitleAndSelection(game);
    expect(game.board()).toBe(SAVED_BOARD);
  });

  it("keeps the run's score when the T confirmation is cancelled", async () => {
    const game = await boot();
    game.start();
    const score = game.earnPoints();
    for (const key of ["p", "t", "Escape"]) game.press(key);
    expect(game.onTitle()).toBe(false);
    expect(game.header()).toBe(score);
  });

  it("starts the next run from 0 and counts up again", async () => {
    const game = await boot();
    game.start();
    game.earnPoints();
    game.press("Escape");
    game.press("Enter");
    game.press("Enter");
    expect(game.header()).toBe("0");
    expect(Number(game.earnPoints().replace(/,/g, ""))).toBeGreaterThan(0);
  });
});

describe("leaving the score screen", () => {
  // These runs also cover the starting initials with nothing valid saved.
  it.each<[string, string | null]>([
    ["Enter", null],
    [" ", "abc"],
    ["Escape", "ABCD"],
  ])("shows 0 after leaving with %j, with the entry saved in full (unsaved keys read %j)", async (leave, unsaved) => {
    const game = await boot({ [SCOREBOARD_KEY]: SAVED_BOARD, [HERO_KEY]: "luna" }, unsaved);
    game.start();
    game.finishRun();
    expect(game.initials()).toBe("AAA");
    const final = game.header();
    expect(final).not.toBe("0");

    game.press("Enter"); // submit the initials
    expect(game.onScoreScreen()).toBe(true);
    expect(game.header(), "submitting alone does not leave the run").toBe(final);
    expect(game.shows(`Final score: ${final}`)).toBe(true);
    const saved = game.board()!;
    expect(JSON.parse(saved).p1.map((e: { name: string; score: number }) => [e.name, e.score.toLocaleString()]))
      .toEqual(expect.arrayContaining([["AAA", final], ["OLD", "777"]]));

    game.press(leave);
    expectZeroOnTitleAndSelection(game);
    expect(game.board()).toBe(saved);
  }, 60_000);
});
