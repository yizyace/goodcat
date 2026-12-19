import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Clock skew must never award more points than an immediate rescue.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    return game.pointsForKitten({ spawnTime: 1000 }, 0);
  });
  assert.deepEqual(actual, 5000);
});
