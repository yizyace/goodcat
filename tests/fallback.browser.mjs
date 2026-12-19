import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Browsers that cannot render the game need a readable explanation.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    return document.querySelector("canvas").textContent.includes("canvas");
  });
  assert.deepEqual(actual, true);
});
