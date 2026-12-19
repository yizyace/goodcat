import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Command shortcuts should neither move players nor unlock audio.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const event = new KeyboardEvent("keydown", { key: "d", metaKey: true, cancelable: true });
    window.dispatchEvent(event);
    return [event.defaultPrevented, game.keys.size, game.themeMusic === null];
  });
  assert.deepEqual(actual, [false, 0, true]);
});
