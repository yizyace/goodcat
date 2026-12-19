import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Simultaneous opposite inputs from different players must not cancel each other.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.keys.add("a");
    game.keys.add("arrowright");
    return [game.inputForControls(game.ARROW_CONTROLS).x, game.inputForControls(game.WASD_CONTROLS).x];
  });
  assert.deepEqual(actual, [1, -1]);
});
