// The starting initials across games and reloads, played through the real game.
// The tests share one device's storage and run in order: four complete games.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame, SCOREBOARD_KEY } from "./realGame";

type Row = { name: string; score: number; date: string };
const OLD: Row = { name: "OLD", score: 777, date: "2026-01-02" };
const BOARD = JSON.stringify({ p1: [OLD], p2: [] });

afterEach(restoreGame);

type Game = Awaited<ReturnType<typeof boot>>;

/** Changes each slot by the given number of letters, then saves. */
function enterInitials(game: Game, steps: [number, number, number], save: "Enter" | " ") {
  steps.forEach((step, slot) => {
    if (slot > 0) game.press("ArrowRight");
    for (let i = 0; i < Math.abs(step); i++) game.press(step > 0 ? "ArrowDown" : "ArrowUp");
  });
  game.press(save);
}

const rows = (game: Game): Row[] => JSON.parse(game.board()!).p1;

/** Whether the initials are stored somewhere other than the scoreboard. */
const remembered = (game: Game, initials: string) =>
  Object.entries(game.stored()).some(([key, value]) => key !== SCOREBOARD_KEY && value.includes(initials));

function expectRowsKept(game: Game, names: string[]) {
  expect(rows(game).map((row) => row.name).sort()).toEqual([...names].sort());
  expect(rows(game)).toContainEqual(OLD);
  for (const row of rows(game)) {
    expect(Object.keys(row).sort()).toEqual(["date", "name", "score"]);
    for (const text of [row.name, row.score.toLocaleString(), row.date]) {
      expect(game.shows(text), `the score screen shows ${text}`).toBe(true);
    }
  }
}

describe("remembered initials", () => {
  let device: Record<string, string> = {};

  it("starts at AAA, then at the saved initials in the next game", async () => {
    const game = await boot({ [SCOREBOARD_KEY]: BOARD, [HERO_KEY]: "luna" });
    game.start();
    game.finishRun();
    expect(game.initials(), "nothing saved yet, whatever the scoreboard holds").toBe("AAA");
    enterInitials(game, [1, 2, 3], "Enter");
    expectRowsKept(game, ["OLD", "BCD"]);
    expect(remembered(game, "BCD"), "stored apart from the scoreboard").toBe(true);

    game.press("Enter");
    game.start();
    game.finishRun();
    expect(game.initials()).toBe("BCD");
    device = game.stored();
  }, 60_000);

  it("survives a reload, and a different save replaces it", async () => {
    // The scoreboard goes back to a row that is not the remembered one.
    const game = await boot({ ...device, [SCOREBOARD_KEY]: BOARD });
    game.start();
    game.finishRun();
    expect(game.initials()).toBe("BCD");
    enterInitials(game, [-2, -2, -5], " "); // B, C, D to Z, A, Y
    expectRowsKept(game, ["OLD", "ZAY"]);
    expect(remembered(game, "ZAY")).toBe(true);
    expect(remembered(game, "BCD"), "the old value is gone").toBe(false);

    game.press("Enter");
    game.start();
    game.finishRun();
    expect(game.initials()).toBe("ZAY");
  }, 60_000);
});
