import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Large backward steps should wrap through the alphabet without producing punctuation.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    return game.rotateLetter("A", -27);
  });
  assert.deepEqual(actual, "Z");
});
