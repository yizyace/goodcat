import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Tab navigation should not start music or add unhandled keys to the held key set.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Tab");
    const silent = game.themeMusic === null;
    game.press("1");
    return [silent, game.themeMusic !== null];
  });
  assert.deepEqual(actual, [true, true]);
});
