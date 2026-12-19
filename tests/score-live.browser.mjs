import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Assistive technology should receive a complete score update after an award.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.awardPoints(120, 0, 0);
    const hud = document.querySelector("#hud");
    return [hud.getAttribute("role"), hud.getAttribute("aria-atomic"), hud.textContent.includes("120")];
  });
  assert.deepEqual(actual, ["status", "true", true]);
});
