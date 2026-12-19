import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Players returning to a tab should be able to identify the active level and day cycle.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");
    game.advanceLevel();
    return document.title;
  });
  assert.deepEqual(actual, "Kitty Rescue | Level 2 of 7 | Night");
});
