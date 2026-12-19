import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("The wall boost should expire without resetting hit progression.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    const b = game.boss;
    b.hitsTaken = 2;
    b.wallClipUntil = Infinity;
    const boost = game.bossCurrentSpeed(b);
    b.wallClipUntil = 0;
    return [Math.round(100 * boost / game.bossCurrentSpeed(b)), b.hitsTaken];
  });
  assert.deepEqual(actual, [150, 2]);
});
