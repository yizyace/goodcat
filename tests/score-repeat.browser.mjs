import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("The last rescue and the final hit must not schedule two level transitions.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    for (const k of game.kittens) k.saved = true;
    game.boss.caught = true;
    let timers = 0;
    const original = window.setTimeout;
    try {
      window.setTimeout = (_, delay) => delay === 2500 ? ++timers : 0;
      game.checkLevelComplete();
      game.checkLevelComplete();
    } finally {
      window.setTimeout = original;
    }
    return timers;
  });
  assert.deepEqual(actual, 1);
});
