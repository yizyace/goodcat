import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("A fresh rescue must start away from buildings, players and other rescues.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");

    return game.kittens.length > 0 && game.kittens.every((k, i) =>
      !game.isBlocked(k.x, k.y) &&
      game.players.every(p => Math.hypot(p.x - k.x, p.y - k.y) >= 140) &&
      game.kittens.slice(0, i).every(p => Math.hypot(p.x - k.x, p.y - k.y) >= 110));
  });
  assert.deepEqual(actual, true);
});
