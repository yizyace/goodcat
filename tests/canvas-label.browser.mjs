import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("The game should have an accessible name and reference the keyboard instructions.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const el = document.querySelector("canvas");
    return [el.getAttribute("aria-label"), el.getAttribute("aria-describedby")];
  });
  assert.deepEqual(actual, ["Kitty Rescue game", "help"]);
});
