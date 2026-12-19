import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Keyboard navigation should reveal a visible, inset focus outline around the game.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const el = document.querySelector("canvas");
    el.focus();
    return [document.activeElement === el, getComputedStyle(el).outlineWidth];
  });
  assert.deepEqual(actual, [true, "4px"]);
});
