import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("A high score should survive out-of-order entries imported from an older game.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const row = { name: "ABC", date: "2026-01-01" };
    game.saveScoreboard({ p1: [{ ...row, score: 120 }, { ...row, score: 520 }], p2: [] });
    return game.topScoreFor(1);
  });
  assert.deepEqual(actual, 520);
});
