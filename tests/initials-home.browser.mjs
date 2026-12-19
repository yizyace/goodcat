import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Home and End reduce repeated keystrokes while correcting the first or last initial.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.beginScoreEntry();
    game.press("End", "ArrowDown", "Home", "ArrowDown");
    return game.scoreEntry.letters;
  });
  assert.deepEqual(actual, ["B", "A", "B"]);
});
