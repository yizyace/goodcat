import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Repeated score submission should preserve descending order and the leaderboard limit.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    for (let i = 1; i <= 12; i++) {
      game.awardPoints(10, 0, 0);
      game.beginScoreEntry();
      game.submitScore();
      game.submitScore();
    }
    const board = game.loadScoreboard();
    return [board.p1.map(e => e.score), board.p2.length];
  });
  assert.deepEqual(actual, [[120, 110, 100, 90, 80, 70, 60, 50, 40, 30], 0]);
});
