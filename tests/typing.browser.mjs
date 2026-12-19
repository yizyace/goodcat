import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Typing in a focused text control should not move a player or change the selected mode.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const field = document.body.appendChild(document.createElement("input"));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }));
    game.update();
    return game.modeSelectIdx;
  });
  assert.deepEqual(actual, 0);
});
