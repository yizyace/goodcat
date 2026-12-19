import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("A missing multiplayer table should not erase valid solo records.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    localStorage.setItem(game.SCOREBOARD_KEY, JSON.stringify({ p1: [{ name: "AAA", score: 15, date: "2026-01-01" }] }));
    return [game.topScoreFor(1), game.topScoreFor(2)];
  });
  assert.deepEqual(actual, [15, 0]);
});
