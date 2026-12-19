import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Page keys should make distant initials quicker to select while retaining wraparound.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.beginScoreEntry();
    game.press("PageUp", "ArrowRight", "PageDown");
    return game.scoreEntry.letters;
  });
  assert.deepEqual(actual, ["V", "F", "A"]);
});
