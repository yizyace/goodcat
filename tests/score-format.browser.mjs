import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Point awards should not shift neighboring score digits while the HUD updates.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const el = document.querySelector("#score");
    return getComputedStyle(el).fontVariantNumeric;
  });
  assert.deepEqual(actual, "tabular-nums");
});
