import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("A repeated collision must count only once in the same immunity window.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    const b = game.boss;
    const hit = () => game.tryHitBoss(b.x, b.y, 22);
    return [hit(), hit(), b.hitsTaken, b.totalInvulnTime];
  });
  assert.deepEqual(actual, [true, false, 1, 5000]);
});
