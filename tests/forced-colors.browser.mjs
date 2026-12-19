import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("The HUD should use system text and background colors when forced colors are on.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const css = document.querySelector("style").textContent;
    return css.includes("(forced-colors: active)") && css.includes("CanvasText");
  });
  assert.deepEqual(actual, true);
});
