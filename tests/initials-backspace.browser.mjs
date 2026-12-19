import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Backspace should clear the current letter and move back without submitting the score.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.beginScoreEntry();
    game.press("ArrowRight", "ArrowDown", "Backspace");
    return [game.scoreEntry.letters.join(""), game.scoreEntry.cursorPos];
  });
  assert.deepEqual(actual, ["AAA", 0]);
});
