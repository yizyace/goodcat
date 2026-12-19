import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Players should be able to silence the menu music and restore it on the next press.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("m");
    const first = game.themeMusic.muted;
    game.press("m");
    return [first, game.themeMusic.muted];
  });
  assert.deepEqual(actual, [true, false]);
});
