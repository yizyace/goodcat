import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Players who request reduced motion can keep the score without a large burst of particles.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    const media = window.matchMedia;
    window.matchMedia = () => ({ matches: true });
    game.catchKitten(game.kittens[0]);
    window.matchMedia = media;
    return [game.particles.length, game.score > 0];
  });
  assert.deepEqual(actual, [0, true]);
});
