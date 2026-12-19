import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Carrying score effects or power pickups across the level boundary confuses players.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    game.awardPoints(100, 0, 0);
    game.update();
    game.advanceLevel();
    return [game.level, game.isNight, game.score, game.powerUps.length, game.floatingScores.length, game.particles.length];
  });
  assert.deepEqual(actual, [2, true, 100, 0, 0, 0]);
});
