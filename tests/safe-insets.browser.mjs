import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("The score and player hints should reserve safe-area space on devices with cutouts.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const css = document.querySelector("style").textContent;
    return ["top", "left", "bottom", "right"].every(side => css.includes("safe-area-inset-" + side));
  });
  assert.deepEqual(actual, true);
});
