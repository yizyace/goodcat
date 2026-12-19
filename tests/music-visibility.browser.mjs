import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("A background tab must not continue playing menu music.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.press("1");
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    return game.themeMusic.paused;
  });
  assert.deepEqual(actual, true);
});
