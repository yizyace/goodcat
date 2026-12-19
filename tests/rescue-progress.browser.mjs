import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Players should be able to see how many rescues are left before the boss.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    game.catchKitten(game.kittens[0]);
    return document.getElementById("title").textContent === (game.kittens.length - 1) + " left";
  });
  assert.deepEqual(actual, true);
});
