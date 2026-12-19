import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Players should be able to locate a newly spawned orb by reading the HUD.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("Enter", "Enter");
    game.update();
    return document.getElementById("help").textContent.includes("orb");
  });
  assert.deepEqual(actual, true);
});
