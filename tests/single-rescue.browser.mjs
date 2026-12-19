import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Two heroes reaching the same rescue must only score once.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    const k = game.kittens[0];
    game.catchKitten(k);
    const points = game.score;
    game.catchKitten(k);
    return [points > 0, points === game.score, game.floatingScores.length];
  });
  assert.deepEqual(actual, [true, true, 1]);
});
