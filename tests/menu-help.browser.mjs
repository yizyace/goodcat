import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("The persistent controls hint should explain how to confirm or cancel a menu choice.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const hint = document.getElementById("help").textContent;
    return ["Enter", "Esc"].every(k => hint.includes(k));
  });
  assert.deepEqual(actual, true);
});
