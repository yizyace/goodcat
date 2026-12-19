import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Matching a positive record should count as a high score without awarding a zero-point record.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.saveScoreboard({ p1: [{ name: "ACE", score: 200, date: "2026-01-01" }], p2: [] });
    game.awardPoints(200, 1, 2);
    game.beginScoreEntry();
    return game.scoreEntry.isHighScore;
  });
  assert.deepEqual(actual, true);
});
