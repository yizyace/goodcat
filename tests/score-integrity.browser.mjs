import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("An invalid entry from storage must not break the high score screen.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    localStorage.setItem(game.SCOREBOARD_KEY, JSON.stringify({ p1: [null, { score: -5 }], p2: [] }));
    return game.topScoreFor(1);
  });
  assert.deepEqual(actual, 0);
});
