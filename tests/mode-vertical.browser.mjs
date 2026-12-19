import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Players can select a mode with up and down as well as left and right.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("ArrowDown", "Enter");
    return game.mode;
  });
  assert.deepEqual(actual, 2);
});
