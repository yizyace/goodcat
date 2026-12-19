import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("A number key should move directly to the matching character slot.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "2");
    return game.charSelectIdx;
  });
  assert.deepEqual(actual, 1);
});
