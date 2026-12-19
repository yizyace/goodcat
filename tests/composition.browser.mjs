import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Confirming text composition must not start a new game.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true }));
    game.update();
    return game.state;
  });
  assert.deepEqual(actual, "mode-select");
});
