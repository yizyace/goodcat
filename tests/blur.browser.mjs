import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Switching windows must not leave a player moving or confirm a stale menu choice.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp" }));
    window.dispatchEvent(new Event("blur"));
    return [game.keys.size, game.justPressed.size];
  });
  assert.deepEqual(actual, [0, 0]);
});
