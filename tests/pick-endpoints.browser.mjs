import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Home and End should reach the first and last unclaimed slots during paired selection.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("2", "Enter", "Enter", "End", "Home");
    return game.charSelectIdx;
  });
  assert.deepEqual(actual, 1);
});
