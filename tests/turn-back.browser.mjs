import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Cancelling the second selection should restore the first player cursor.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("2", "Enter");

    game.press("ArrowRight", "Enter", "Escape");
    return [game.charSelectingPlayer, game.charSelectIdx, game.state];
  });
  assert.deepEqual(actual, [0, 1, "character-select"]);
});
