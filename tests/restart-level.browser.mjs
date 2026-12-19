import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("A solo player should be able to start over quickly without repeating character selection.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    game.awardPoints(300, 20, 20);
    game.advanceLevel();
    game.press("r");
    return [game.score, game.level, game.state];
  });
  assert.deepEqual(actual, [0, 1, "playing"]);
});
