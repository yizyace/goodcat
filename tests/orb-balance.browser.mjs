import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Each player should get the same orb rate in solo and paired play.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const before = [game.powerUpCap(), game.powerUpIntervalMs()];
    game.press("2", "Enter");
    return [before, [game.powerUpCap(), game.powerUpIntervalMs()]];
  });
  assert.deepEqual(actual, [[1, 30000], [2, 15000]]);
});
