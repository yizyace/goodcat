import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Keyboard users navigating by landmark should be able to jump to the game.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    return document.querySelector("main canvas")?.id;
  });
  assert.deepEqual(actual, "game");
});
