import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Diagonal movement should cover the same distance as movement along one axis.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.keys.add("w");
    game.keys.add("d");
    const { x, y } = game.inputForControls(game.WASD_CONTROLS);
    return [Math.abs(Math.hypot(x, y) - 1) < 1e-9, x > 0, y < 0];
  });
  assert.deepEqual(actual, [true, true, true]);
});
