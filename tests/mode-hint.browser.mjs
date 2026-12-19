import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Solo players should not see a second set of movement keys during play.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");
    return document.getElementById("help").textContent;
  });
  assert.deepEqual(actual, "Move with arrows · Esc to quit");
});
