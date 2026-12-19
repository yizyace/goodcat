import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Players can advance once without a second jump from the scheduled transition.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    for (const k of game.kittens) k.saved = true;
    game.boss.caught = true;
    game.checkLevelComplete();
    game.press("Enter");
    return [game.level, game.state];
  });
  assert.deepEqual(actual, [2, "playing"]);
});
