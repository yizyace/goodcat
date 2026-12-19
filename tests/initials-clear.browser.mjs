import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("A player who made a mistake can reset all three letters before submission.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.beginScoreEntry();
    game.press("ArrowDown", "ArrowRight", "ArrowDown", "Delete");
    return [game.scoreEntry.letters.join(""), game.scoreEntry.cursorPos];
  });
  assert.deepEqual(actual, ["AAA", 0]);
});
